#!/usr/bin/env node
/**
 * 生成扩展发行包 + docs/update.json
 *
 * 用法：
 *   node tools/release.js            # 只生成 dist/*.zip 和 docs/update.json
 *   node tools/release.js --tag      # 额外创建本地 git tag v<version>
 *   node tools/release.js --push     # 推送到 origin/main 并推送 tag
 *
 * 扩展本身没有构建步骤：这里只做打包、校验和、生成客户端更新清单。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const DIST_DIR = path.join(ROOT, 'dist');
const UPDATE_FILE = path.join(ROOT, 'docs', 'update.json');
const RELEASE_DIR = path.join(ROOT, 'docs', 'releases');
const REPO = 'gdpyy/nomo';
const BRANCH = 'main';

const args = process.argv.slice(2);
const version = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8')).version;
const tag = `v${version}`;
const zipName = `nomo-extension-${tag}.zip`;
const zipPath = path.join(DIST_DIR, zipName);

/* ---------------- ZIP ---------------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function walk(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out;
}

function dosDateTime(d) {
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  return { date, time };
}

function buildZip(srcDir, outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const skip = /(^|\/)(\.DS_Store|Thumbs\.db|simhei\.ttf)$/;
  const files = walk(srcDir).filter((f) => !skip.test(f));
  const { date, time } = dosDateTime(new Date());
  const parts = [];
  const central = [];
  let offset = 0;

  for (const rel of files) {
    const data = fs.readFileSync(path.join(srcDir, rel));
    const name = Buffer.from(rel, 'utf8');
    const crc = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, body);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt16LE(time, 12);
    cen.writeUInt16LE(date, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);

    offset += local.length + name.length + body.length;
  }

  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outFile, Buffer.concat([...parts, centralBuf, eocd]));
  return files.length;
}

/* ---------------- 发行说明 ---------------- */
function changelogSection() {
  const text = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const esc = version.replace(/\./g, '\\.');
  const m = text.match(new RegExp(`##\\s*${esc}[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s|$)`));
  return (m && m[1].trim()) || '';
}

function shortNotes(section) {
  return section
    .split('\n')
    .map((l) => l.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(' · ')
    .replace(/\s+/g, ' ')
    .slice(0, 280);
}

function writeReleaseNotes(section) {
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  const file = path.join(RELEASE_DIR, `${tag}.md`);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, `# NOMO ${tag}\n\n${section || '- 版本更新'}\n`, 'utf8');
  }
  return file;
}

/* ---------------- 主流程 ---------------- */
const changed = buildZip(EXT_DIR, zipPath);

// 只保留当前版本的安装包，旧 zip 从工作区移除（历史提交仍会保留旧 blob）
let removedOld = 0;
for (const name of fs.readdirSync(DIST_DIR)) {
  if (!/^nomo-extension-v.*\.zip$/.test(name)) continue;
  const p = path.join(DIST_DIR, name);
  if (p === zipPath) continue;
  fs.rmSync(p);
  removedOld++;
}
const buf = fs.readFileSync(zipPath);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

const section = changelogSection();
const notesFile = writeReleaseNotes(section);
const notes = shortNotes(section) || `NOMO ${tag}`;

let releasedAt = new Date().toISOString();
try {
  const old = JSON.parse(fs.readFileSync(UPDATE_FILE, 'utf8'));
  if (old.version === version && old.releasedAt) releasedAt = old.releasedAt;
} catch (e) {
  /* 第一次生成 */
}

const manifest = {
  version,
  releasedAt,
  notes,
  url: `https://gitee.com/${REPO}/releases/tag/${tag}`,
  download: `https://gitee.com/${REPO}/raw/${BRANCH}/dist/${zipName}`,
  sha256,
  size: buf.length,
  minChrome: '110',
  releaseNotes: `https://gitee.com/${REPO}/blob/${BRANCH}/docs/releases/${tag}.md`,
};

fs.writeFileSync(UPDATE_FILE, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

if (args.includes('--tag')) {
  try {
    execFileSync('git', ['tag', '-a', tag, '-m', `NOMO ${tag}`], { cwd: ROOT, stdio: 'inherit' });
  } catch (e) {
    console.log(`tag ${tag} 已存在，跳过`);
  }
}

if (args.includes('--push')) {
  execFileSync('git', ['push', 'origin', BRANCH], { cwd: ROOT, stdio: 'inherit' });
  execFileSync('git', ['push', 'origin', tag], { cwd: ROOT, stdio: 'inherit' });
}

console.log('');
console.log(`version   ${version}`);
console.log(`files     ${changed}`);
console.log(`old zips  ${removedOld} removed`);
console.log(`zip       ${path.relative(ROOT, zipPath)}  (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
console.log(`sha256    ${sha256}`);
console.log(`notes     ${path.relative(ROOT, notesFile)}`);
console.log(`manifest  ${path.relative(ROOT, UPDATE_FILE)}`);
console.log('');
console.log('下一步：把 dist/*.zip 和 docs/update.json 提交，打 tag 并推送。');
console.log(`Gitee 发行版需要网页/令牌创建：https://gitee.com/${REPO}/releases/new?tag=${tag}`);

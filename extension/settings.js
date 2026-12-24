import { isValidCron, describeCron } from './lib/cron.js';
import { mountCronBuilder } from './lib/cron-builder.js';

const $ = (id) => document.getElementById(id);

function send(msg) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    setTimeout(() => finish({ timeout: true }), 30000);
    try {
      chrome.runtime.sendMessage(msg, (r) => finish(r || { error: (chrome.runtime.lastError || {}).message }));
    } catch (e) {
      finish({ error: String(e.message || e) });
    }
  });
}

async function applyTheme(t) {
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
}

const DEFAULT_HUB_URL = 'http://127.0.0.1:17890';
function normalizeHubUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch (e) {
    return '';
  }
}

async function saveHubUrl(url, quiet) {
  const cur = (await chrome.storage.local.get('hubConfig')).hubConfig || {};
  const next = Object.assign({ token: '', enabled: true }, cur, { url: url || DEFAULT_HUB_URL, enabled: true });
  await chrome.storage.local.set({ hubConfig: next });
  $('hub-url').value = next.url;
  if (!quiet) {
    $('hub-hint').innerHTML = `已保存：<span class="ok">${next.url}</span> · 插件将向该地址上报数据`;
  }
  send({ type: 'hub-flush' });
}

async function init() {
  const st = await chrome.storage.local.get([
    'notify', 'reportCron', 'theme', 'erpFeatures',
    'shopProfile', 'shopDiag', 'adsProfile', 'sampleQuickData',
    'updateConfig', 'updateInfo', 'updateCheckedAt', 'updateError',
    'hubConfig',
  ]);
  const hubUrl = normalizeHubUrl(st.hubConfig && st.hubConfig.url) || DEFAULT_HUB_URL;
  $('hub-url').value = hubUrl;
  $('hub-hint').innerHTML = `当前中台地址：<span class="ok">${hubUrl}</span> · 插件会把店铺数据上报到此地址`;
  $('hub-save').addEventListener('click', async () => {
    const url = normalizeHubUrl($('hub-url').value);
    if (!url) {
      $('hub-hint').innerHTML = '<span class="bad">地址格式无效，请输入 http:// 或 https:// 开头的地址</span>';
      return;
    }
    await saveHubUrl(url);
  });
  $('hub-test').addEventListener('click', async () => {
    const url = normalizeHubUrl($('hub-url').value);
    if (!url) {
      $('hub-hint').innerHTML = '<span class="bad">地址格式无效</span>';
      return;
    }
    const btn = $('hub-test');
    btn.disabled = true;
    btn.textContent = '连接中…';
    const r = await send({ type: 'hub-test', url });
    btn.disabled = false;
    btn.textContent = '测试连接';
    if (r && r.ok) {
      $('hub-hint').innerHTML = `<span class="ok">连接成功：${url} · 中台 v${r.version || '—'} · ${r.shops ?? 0} 家店铺</span>`;
    } else {
      $('hub-hint').innerHTML = `<span class="bad">连接失败：${(r && r.error) || '无响应'}</span>`;
    }
  });
  $('hub-reset').addEventListener('click', async () => {
    await saveHubUrl(DEFAULT_HUB_URL);
  });
  const notify = st.notify || {};
  $('notify-url').value = notify.url || '';
  $('notify-app-id').value = notify.appId || '';
  $('notify-app-secret').value = notify.appSecret || '';
  $('notify-hint').textContent = notify.url ? '已配置，有新消息会推送到这里' : '未配置时不会推送任何消息';

  // 妙手功能开关（默认全开）
  const erp = Object.assign({ annotate: true, applyAll: true, moveBtn: true, idSearch: true }, st.erpFeatures || {});
  $('erp-annotate').checked = erp.annotate !== false;
  $('erp-apply-all').checked = erp.applyAll !== false;
  $('erp-move-btn').checked = erp.moveBtn !== false;
  $('erp-id-search').checked = erp.idSearch !== false;

  // 店铺
  if (st.shopDiag) renderDiag(st.shopDiag);
  renderProfile(st.shopProfile);

  const cron = st.reportCron || '0 8-23 * * *';

  // 可视化 Cron 构造器
  const builder = mountCronBuilder($('cron-builder'), cron, (expr) => {
    const ok = isValidCron(expr);
    $('cron-hint').innerHTML = ok
      ? `${describeCron(expr)} · 默认 <span class="kbd">0 8-23 * * *</span>`
      : '<span class="bad">表达式无效</span>';
  });
  window.__cronBuilder = builder;
  $('cron-hint').innerHTML = `${describeCron(cron)} · 默认 <span class="kbd">0 8-23 * * *</span>`;

  const theme = st.theme === 'light' ? 'light' : 'dark';
  $('theme').value = theme;
  applyTheme(theme);

  $('version').textContent = `版本 ${chrome.runtime.getManifest().version}`;

  // 版本更新
  const u = Object.assign({ auto: true, feishu: true }, st.updateConfig || {});
  $('update-auto').checked = u.auto !== false;
  $('update-feishu').checked = u.feishu !== false;
  renderUpdate(st.updateInfo, st.updateCheckedAt, st.updateError);

  // 样品页：快显达人数据
  $('sample-quick-data').checked = st.sampleQuickData !== false;
  $('sample-quick-data').addEventListener('change', (e) => {
    chrome.storage.local.set({ sampleQuickData: !!e.target.checked });
  });

  // 商机中心：表格视图
  $('opp-table-view').checked = st.oppTableView !== false;
  $('opp-table-view').addEventListener('change', (e) => {
    chrome.storage.local.set({ oppTableView: !!e.target.checked });
  });
}

async function saveNotify() {
  const cur = (await chrome.storage.local.get('notify')).notify || {};
  const url = $('notify-url').value.trim();
  const appId = $('notify-app-id').value.trim();
  const appSecret = $('notify-app-secret').value.trim();
  await send({ type: 'notify-config', notify: Object.assign({}, cur, { url, appId, appSecret, enabled: true }) });
  return { url, appId, appSecret };
}

$('notify-save').addEventListener('click', async () => {
  const { url, appId, appSecret } = await saveNotify();
  $('notify-hint').textContent = url
    ? `已保存${appId && appSecret ? '（评价图片已启用）' : '（未填应用凭证，评价图片用链接）'}`
    : '已清空地址';
});

$('notify-test').addEventListener('click', async () => {
  const btn = $('notify-test');
  btn.disabled = true;
  btn.textContent = '发送中…';
  await saveNotify();
  const r = await send({ type: 'notify-test' });
  btn.disabled = false;
  btn.textContent = '发送测试消息';
  $('notify-hint').textContent = r && r.ok ? '已发送，请查看飞书群' : `发送失败：${(r && (r.error || r.status)) || '未知'}`;
});

$('notify-test-card').addEventListener('click', async () => {
  const btn = $('notify-test-card');
  btn.disabled = true;
  btn.textContent = '发送中…';
  await saveNotify();
  const r = await send({ type: 'ratings-test-card' });
  btn.disabled = false;
  btn.textContent = '测试评价卡片';
  if (r && r.ok) $('notify-hint').textContent = '评价卡片已发送，请查看飞书群';
  else if (r && r.error === 'NO_REVIEW') $('notify-hint').textContent = '当前店铺没有评价，无法测试评价卡片';
  else $('notify-hint').textContent = `发送失败：${(r && (r.error || r.status)) || '未知'}`;
});

$('cron-save').addEventListener('click', async () => {
  const expr = window.__cronBuilder ? window.__cronBuilder.getExpr() : '0 8-23 * * *';
  if (!isValidCron(expr)) {
    $('cron-hint').innerHTML = '<span class="bad">表达式无效</span>';
    return;
  }
  await chrome.storage.local.set({ reportCron: expr });
  $('cron-hint').innerHTML = `<span class="ok">已保存</span> · ${describeCron(expr)} · 表达式 <span class="kbd">${expr}</span>`;
});

$('report-now').addEventListener('click', async () => {
  const btn = $('report-now');
  btn.disabled = true;
  btn.textContent = '发送中…';
  const r = await send({ type: 'report-now' });
  btn.disabled = false;
  btn.textContent = '立即发送一次日报';
  $('cron-hint').innerHTML = r && r.ok ? '<span class="ok">日报已发送</span>' : `<span class="bad">发送失败：${(r && r.error) || '未知'}</span>`;
});

$('theme').addEventListener('change', async (e) => {
  const t = e.target.value;
  await chrome.storage.local.set({ theme: t });
  applyTheme(t);
});

/* ---------------- 妙手功能开关 ---------------- */
const ERP_KEYS = [
  ['erp-annotate', 'annotate'],
  ['erp-apply-all', 'applyAll'],
  ['erp-move-btn', 'moveBtn'],
  ['erp-id-search', 'idSearch'],
];

async function saveErp() {
  const v = {};
  for (const [id, key] of ERP_KEYS) v[key] = $(id).checked;
  await chrome.storage.local.set({ erpFeatures: v });
  const off = ERP_KEYS.filter(([id]) => !$(id).checked).map(([, k]) => k);
  $('erp-hint').innerHTML = off.length
    ? `<span class="bad">已关闭 ${off.length} 项</span> · 妙手页面 1~2 秒内生效`
    : '<span class="ok">已全部开启</span> · 妙手页面 1~2 秒内生效';
}

for (const [id] of ERP_KEYS) $(id).addEventListener('change', saveErp);

/* ---------------- 店铺识别 ---------------- */
function fmtId(id) {
  const s = String(id || '');
  return s.length > 10 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s || '—';
}

function renderProfile(p) {
  const el = $('shop-current');
  if (!el) return;
  if (!p || !p.sellerId) {
    el.innerHTML = '<span class="bad">未识别到店铺</span>（请登录卖家后台后点「重新检测」）';
    return;
  }
  const name = p.shopName || p.sellerId;
  const ads = p.adsAccountId
    ? `广告账号 ${fmtId(p.adsAccountId)}${p.bcId ? ' · BC ' + fmtId(p.bcId) : ''}`
    : '广告账号：未获取（打开一次广告后台的 GMV Max 页面即可自动记录）';
  const at = p.at ? new Date(p.at).toLocaleString('zh-CN', { hour12: false }) : '';
  el.innerHTML =
    `<b>${name}</b><br>` +
    `seller_id ${p.sellerId}${p.region ? ' · ' + p.region : ''}${p.shopCode ? ' · ' + p.shopCode : ''}<br>` +
    `${ads}<br><span class="muted">识别时间 ${at}</span>`;
}

function renderDiag(d) {
  const lines = [];
  const at = d.at ? new Date(d.at) : new Date();
  lines.push(`检测时间：${at.toLocaleString('zh-CN', { hour12: false })}`);
  for (const a of d.attempts || []) {
    if (a.where === 'cookie') lines.push(`· Cookie：seller_id ${a.sellerId || '—'}`);
    else if (a.ok) lines.push(`· ${a.where === 'seller-tab' ? '卖家页面' : '后台直连'}：成功（${a.shopName || '已识别'}）`);
    else lines.push(`· ${a.where === 'seller-tab' ? '卖家页面' : '后台直连'}：失败 ${a.error || ''}`);
  }
  const p = d.profile;
  lines.push(p ? `结论：${p.shopName || p.sellerId}（seller_id ${p.sellerId}）` : '结论：未识别到店铺');
  if (p && !p.adsAccountId) lines.push('提示：打开一次广告后台（ads.tiktok.com），会自动记录广告账号');
  const el = $('shop-diag-out');
  el.textContent = lines.join('\n');
  el.classList.add('on');
}

$('shop-diag').addEventListener('click', async () => {
  const btn = $('shop-diag');
  btn.disabled = true;
  btn.textContent = '检测中…';
  const r = await send({ type: 'shop-diag' });
  btn.disabled = false;
  btn.textContent = '重新检测';
  if (!r || r.error) {
    $('shop-hint').innerHTML = `<span class="bad">检测失败：${(r && r.error) || '无响应'}</span>`;
    return;
  }
  renderProfile(r.profile);
  renderDiag({ at: Date.now(), ...r });
  $('shop-hint').innerHTML = r.profile
    ? `<span class="ok">已识别：${r.profile.shopName || r.profile.sellerId}</span>`
    : '没识别到店铺：确认卖家后台已登录、并且是 seller.tiktokshopglobalselling.com';
});

/* ---------------- 版本更新 ---------------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function renderUpdate(info, checkedAt, error) {
  const el = $('update-current');
  if (!el) return;
  const cur = chrome.runtime.getManifest().version;
  const checked = checkedAt ? new Date(checkedAt).toLocaleString('zh-CN', { hour12: false }) : '—';
  const lines = [`<b>当前 v${esc(cur)}</b>`];
  if (info && info.version) {
    lines.push(`<span class="ok">发现新版本 v${esc(info.version)}</span>`);
    if (info.notes) lines.push(`<span class="muted">${esc(info.notes).slice(0, 180)}</span>`);
  } else if (error) {
    lines.push(`<span class="bad">上次检查失败：${esc(error)}</span>`);
  } else {
    lines.push('<span class="ok">已是最新版本</span>');
  }
  lines.push(`<span class="muted">上次检查 ${esc(checked)}</span>`);
  el.innerHTML = lines.join('<br>');
}

async function saveUpdateConfig(patch) {
  const cur = (await chrome.storage.local.get('updateConfig')).updateConfig || {};
  await send({ type: 'update-config', config: Object.assign({}, cur, patch) });
}

$('update-auto').addEventListener('change', (e) => saveUpdateConfig({ auto: e.target.checked }));
$('update-feishu').addEventListener('change', (e) => saveUpdateConfig({ feishu: e.target.checked }));

$('update-check').addEventListener('click', async () => {
  const btn = $('update-check');
  btn.disabled = true;
  btn.textContent = '检查中…';
  const r = await send({ type: 'check-update', manual: true });
  btn.disabled = false;
  btn.textContent = '立即检查';
  const s = await chrome.storage.local.get(['updateInfo', 'updateCheckedAt', 'updateError']);
  renderUpdate(s.updateInfo, s.updateCheckedAt, s.updateError);
  if (r && r.hasUpdate) $('update-hint').innerHTML = `<span class="ok">发现新版本 v${esc(r.latest)}</span>`;
  else if (r && r.ok) $('update-hint').innerHTML = '<span class="ok">已是最新版本</span>';
  else $('update-hint').innerHTML = `<span class="bad">检查失败：${esc((r && r.error) || '无响应')}</span>`;
});

$('update-open').addEventListener('click', async () => {
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  const url = (updateInfo && (updateInfo.url || updateInfo.download)) || 'https://gitee.com/gdpyy/nomo/releases';
  chrome.tabs.create({ url });
});

/* ---------------- 数据大屏 ---------------- */
$('bigscreen-open').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('bigscreen.html') });
});

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (!changes.updateInfo && !changes.updateCheckedAt && !changes.updateError) return;
    chrome.storage.local
      .get(['updateInfo', 'updateCheckedAt', 'updateError'])
      .then((s) => renderUpdate(s.updateInfo, s.updateCheckedAt, s.updateError));
  });
} catch (e) {
  /* ignore */
}

init();

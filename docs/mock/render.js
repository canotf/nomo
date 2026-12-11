// 生成 README 用的产品展示图（docs/assets/showcase.png）
// 用法：node docs/mock/render.js
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const CHROME =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const file = path.resolve(__dirname, 'showcase.html');
const out = path.resolve(__dirname, '../assets/showcase.png');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: fs.existsSync(CHROME) ? CHROME : undefined,
    headless: true,
    args: ['--allow-file-access-from-files', '--font-render-hinting=none', '--force-color-profile=srgb'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1120, height: 1000, deviceScaleFactor: 2 });
    await page.goto('file:///' + file.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: out, type: 'png' });
    console.log('saved', out);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

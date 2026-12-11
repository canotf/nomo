#!/usr/bin/env node
/**
 * 扩展冒烟测试：临时 Chrome 加载 extension/，验证版本检查与更新横幅
 * 用法：node tools/smoke-update.js
 */
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require('puppeteer-core');

const CHROME =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const EXT = process.env.EXT_DIR || path.resolve(__dirname, '..', 'extension');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nomo-smoke-'));
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    userDataDir: profile,
    defaultViewport: null,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-extensions',
      '--enable-unsafe-extension-debugging',
      '--window-position=-32000,-32000',
      '--window-size=1280,900',
    ],
  });

  try {
    const session = await browser.target().createCDPSession();
    const { id } = await session.send('Extensions.loadUnpacked', { path: EXT });
    console.log('extension id:', id);

    const swTarget = await browser.waitForTarget(
      (t) => t.type() === 'service_worker' && t.url().includes(id),
      { timeout: 20000 }
    );
    const worker = await swTarget.worker();
    const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
    console.log('manifest version:', version);

    const page = await browser.newPage();
    await page.goto(`chrome-extension://${id}/popup.html`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1200));

    const result = await page.evaluate(
      async () => await chrome.runtime.sendMessage({ type: 'check-update', manual: true })
    );
    console.log('check-update:', JSON.stringify(result));
    if (!result || result.ok !== true) {
      throw new Error('check-update failed: ' + JSON.stringify(result));
    }

    const stored = await page.evaluate(
      async () => await chrome.storage.local.get(['updateCheckedAt', 'updateError', 'updateInfo'])
    );
    console.log('storage:', JSON.stringify(stored));

    // 注入一个假的新版本，验证弹窗横幅
    await page.evaluate(async () => {
      await chrome.storage.local.set({
        updateDismissedVersion: '',
        updateInfo: {
          version: '9.9.9',
          current: chrome.runtime.getManifest().version,
          notes: '测试更新横幅：这是一条更新说明。',
          url: 'https://gitee.com/gdpyy/nomo/releases',
        },
      });
    });
    await new Promise((r) => setTimeout(r, 400));
    const banner = await page.evaluate(() => {
      const el = document.getElementById('update-section');
      return {
        display: el ? getComputedStyle(el).display : 'missing',
        title: document.getElementById('update-title')?.textContent || '',
        notes: document.getElementById('update-notes')?.textContent || '',
      };
    });
    console.log('banner:', JSON.stringify(banner));

    const settings = await browser.newPage();
    await settings.goto(`chrome-extension://${id}/settings.html`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 800));
    const info = await settings.evaluate(() => ({
      version: document.getElementById('version')?.textContent || '',
      status: document.getElementById('update-current')?.innerText || '',
      auto: document.getElementById('update-auto')?.checked,
      feishu: document.getElementById('update-feishu')?.checked,
    }));
    console.log('settings:', JSON.stringify(info));

    await page.evaluate(async () => {
      await chrome.storage.local.remove(['updateInfo', 'updateDismissedVersion']);
    });

    if (banner.display === 'none' || banner.display === 'missing') {
      throw new Error('update banner not visible');
    }
    console.log('SMOKE_OK');
  } finally {
    await browser.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error('SMOKE_FAIL', e && e.message ? e.message : e);
  process.exit(1);
});

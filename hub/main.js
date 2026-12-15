'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  shell,
  dialog,
  clipboard,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { startServer, stopServer, getHubUrl, getPort } = require('./server');

/* ------------------------------------------------------------------ *
 * 单实例锁
 * 必须在 app ready 之前拿锁；拿不到就说明已经有一个中台在跑，
 * 直接退出，由已运行的实例把浏览器打开。
 * ------------------------------------------------------------------ */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  bootstrap();
}

function bootstrap() {
  const isHidden = process.argv.includes('--hidden');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let tray = null;
  let splash = null;
  let ready = false;
  let pendingOpen = false;
  let quitting = false;

  /* Windows 任务栏/通知里的应用身份，打包后建议保持稳定 */
  app.setAppUserModelId('com.nomo.hub');

  /* ---------- 日志：没有控制台，所有异常必须落文件 ---------- */
  const logDir = path.join(app.getPath('userData'), 'logs');
  const logFile = path.join(logDir, 'hub.log');
  function log(...args) {
    try {
      fs.mkdirSync(logDir, { recursive: true });
      try {
        if (fs.statSync(logFile).size > 2 * 1024 * 1024) fs.renameSync(logFile, logFile + '.1');
      } catch {
        /* 文件还不存在或重命名失败，忽略 */
      }
      fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${args.map(String).join(' ')}\n`);
    } catch {
      /* 日志失败不能影响主流程 */
    }
  }

  /* ---------- 打开中台：服务没起来之前先记下，起来后再开 ---------- */
  function openHub() {
    if (!ready) {
      pendingOpen = true;
      return;
    }
    log('open hub', getHubUrl());
    shell.openExternal(getHubUrl()).catch((e) => log('openExternal failed', e.message));
  }

  app.on('second-instance', (_event, argv) => {
    log('second-instance', argv.join(' '));
    /* 开机自启触发的重复实例不打扰用户；用户双击才打开浏览器 */
    if (!argv.includes('--hidden')) openHub();
  });

  /* 没有窗口时也不要退出，托盘应用要常驻 */
  app.on('window-all-closed', () => {
    /* 故意空实现 */
  });

  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    Promise.resolve(stopServer())
      .catch((err) => log('stopServer failed', err && err.message))
      .finally(() => {
        try {
          tray && tray.destroy();
        } catch {
          /* ignore */
        }
        app.exit(0);
      });
  });

  process.on('uncaughtException', (err) => {
    log('uncaughtException', err && (err.stack || err.message));
    if (ready) dialog.showErrorBox('NOMO 中台异常', String((err && err.message) || err));
  });
  process.on('unhandledRejection', (err) => {
    log('unhandledRejection', err && (err.stack || err.message));
  });

  app
    .whenReady()
    .then(async () => {
      createSplash();
      const startedAt = Date.now();

      try {
        await startServer({ dataDir: app.getPath('userData') });
        log('server listening', getHubUrl());
      } catch (err) {
        log('server failed', err && (err.stack || err.message));
        if (splash) splash.destroy();
        dialog.showErrorBox(
          'NOMO 中台启动失败',
          `端口 ${getPort()} 可能被其他程序占用。\n\n${(err && err.message) || err}`
        );
        app.exit(1);
        return;
      }

      ready = true;
      createTray();

      /* 启动动画至少停留 900ms，避免一闪而过 */
      const rest = 900 - (Date.now() - startedAt);
      if (rest > 0) await sleep(rest);

      if (splash) {
        splash.destroy();
        splash = null;
      }

      /* 开机自启时静默进托盘；用户双击 / 第二次启动则直接打开中台 */
      if (!isHidden || pendingOpen) openHub();
    })
    .catch((err) => {
      log('bootstrap failed', err && (err.stack || err.message));
      dialog.showErrorBox('NOMO 中台启动失败', String((err && err.message) || err));
      app.exit(1);
    });

  /* ------------------------------------------------------------------ */
  function createSplash() {
    splash = new BrowserWindow({
      width: 380,
      height: 250,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: true,
      show: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        devTools: false,
      },
    });

    splash.loadFile(path.join(__dirname, 'splash.html'));
    splash.once('ready-to-show', () => {
      if (splash) splash.show();
    });
    splash.on('closed', () => {
      splash = null;
    });
  }

  function createTray() {
    const iconPath = path.join(__dirname, 'assets', 'tray.png');
    let icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
    if (process.platform === 'win32') icon = icon.resize({ width: 16, height: 16 });

    /* portable 版会把 exe 解压到临时目录，自启必须指回原始 exe */
    const launchPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;

    tray = new Tray(icon);
    tray.setToolTip(`NOMO 中台 · 运行中 · ${getHubUrl()}`);

    const menu = Menu.buildFromTemplate([
      { label: '打开中台', click: openHub },
      {
        label: '复制访问地址',
        click: () => clipboard.writeText(getHubUrl()),
      },
      { type: 'separator' },
      {
        label: '开机自启',
        type: 'checkbox',
        checked: app.isPackaged ? app.getLoginItemSettings({ path: launchPath }).openAtLogin : false,
        enabled: app.isPackaged,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, path: launchPath, args: ['--hidden'] });
          log('setLoginItemSettings', item.checked, launchPath);
        },
      },
      { label: '打开数据目录', click: () => shell.openPath(app.getPath('userData')) },
      { label: '打开日志', click: () => shell.openPath(logFile) },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]);

    tray.setContextMenu(menu);
    /* Windows 左键单击直接打开中台，右键弹菜单 */
    tray.on('click', openHub);
  }
}

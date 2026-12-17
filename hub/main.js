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

/* 应用显示名称：NOMO 中台。
 * 数据目录跟随安装目录，不再默认写到 C 盘 %APPDATA%：
 *   安装版：<用户选择的安装目录>\data
 *   便携版：<便携 exe 所在目录>\data
 *   开发模式：hub\data
 * 可通过环境变量 NOMO_HUB_DATA_DIR 覆盖。 */
app.setName('NOMO 中台');
const OLD_USER_DATA = path.join(app.getPath('appData'), 'NOMO Hub');
function resolveUserDataDir() {
  const custom = String(process.env.NOMO_HUB_DATA_DIR || '').trim();
  if (custom) return path.resolve(custom);
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(String(process.env.PORTABLE_EXECUTABLE_DIR), 'data');
  }
  if (app.isPackaged) return path.join(path.dirname(process.execPath), 'data');
  return path.join(__dirname, 'data');
}
const USER_DATA_DIR = resolveUserDataDir();
try {
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  fs.accessSync(USER_DATA_DIR, fs.constants.W_OK);
} catch (err) {
  dialog.showErrorBox(
    'NOMO 中台数据目录不可写',
    `无法在安装目录下写入数据：\n${USER_DATA_DIR}\n\n请重新安装到当前用户有写入权限的目录后再启动。`
  );
  app.exit(1);
}
/* 升级兼容：新数据目录还没有数据库时，从旧版 %APPDATA%\NOMO Hub 复制一次，旧目录保留不删 */
function migrateOldUserData() {
  try {
    if (path.resolve(USER_DATA_DIR).toLowerCase() === path.resolve(OLD_USER_DATA).toLowerCase()) return;
    if (fs.existsSync(path.join(USER_DATA_DIR, 'hub.db'))) return;
    if (!fs.existsSync(path.join(OLD_USER_DATA, 'hub.db'))) return;
    for (const name of ['hub.db', 'hub.db-wal', 'hub.db-shm', 'logs', 'updates', 'backups']) {
      const src = path.join(OLD_USER_DATA, name);
      if (!fs.existsSync(src)) continue;
      fs.cpSync(src, path.join(USER_DATA_DIR, name), { recursive: true, force: false, errorOnExist: false });
    }
  } catch (err) {
    /* 迁移失败不影响新目录启动，原目录仍保留 */
  }
}
migrateOldUserData();
app.setPath('userData', USER_DATA_DIR);

const { startServer, stopServer, getHubUrl, getPort } = require('./server');

/* ------------------------------------------------------------------ *
 * 单实例锁
 * 必须在 app ready 之前拿锁；拿不到就说明已经有一个中台在跑，
 * 直接退出，由已运行的实例把窗口唤起到前台。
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
  let mainWindow = null;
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

  /* ---------- 打开中台：桌面应用窗口（服务没起来前先记下） ---------- */
  function openHub() {
    if (!ready) {
      pendingOpen = true;
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      return;
    }
    log('open hub window', getHubUrl());
    createMainWindow();
  }

  function openInBrowser() {
    if (!ready) {
      pendingOpen = true;
      return;
    }
    log('open hub in browser', getHubUrl());
    shell.openExternal(getHubUrl()).catch((e) => log('openExternal failed', e.message));
  }

  app.on('second-instance', (_event, argv) => {
    log('second-instance', argv.join(' '));
    /* 开机自启触发的重复实例不打扰用户；用户双击才唤起窗口 */
    if (!argv.includes('--hidden')) openHub();
  });

  app.on('activate', () => {
    if (ready) openHub();
  });

  /* 关闭窗口时隐藏到托盘，服务继续在后台运行；退出请使用托盘菜单 */
  app.on('window-all-closed', () => {
    /* 故意空实现，托盘应用常驻 */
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

      /* 开机自启时静默进托盘；用户双击 / 第二次启动则打开应用窗口 */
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

  function createMainWindow() {
    const iconPath = path.join(__dirname, 'assets', 'icon.png');
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1100,
      minHeight: 700,
      title: 'NOMO 中台',
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      show: false,
      backgroundColor: '#f5f4fa',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    mainWindow.setMenuBarVisibility(false);
    mainWindow.loadURL(getHubUrl());

    mainWindow.once('ready-to-show', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
    });

    /* 页面内打开外部链接 / 新窗口时交给系统浏览器 */
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(getHubUrl())) {
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
      }
    });

    /* 关闭按钮隐藏到托盘，避免误关后台服务 */
    mainWindow.on('close', (event) => {
      if (quitting) return;
      event.preventDefault();
      mainWindow.hide();
      log('window hidden to tray');
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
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
      { label: '在浏览器中打开', click: openInBrowser },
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
    /* Windows 左键单击直接打开中台窗口，右键弹菜单 */
    tray.on('click', openHub);
  }
}

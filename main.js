/* 狸猫工具箱 PC 客户端（Electron 壳）
 * 加载线上站点 https://netdisk.limaosou.com，本地不跑任何服务端逻辑。
 * 特性：
 *  - 单实例：重复双击时唤起已有窗口
 *  - 关闭窗口 = 最小化到系统托盘（首次隐藏有气泡提示），托盘菜单「退出」才真正退出
 *  - 站外链接（夸克/百度官网等）自动用系统浏览器打开
 *  - 文件下载（如分享记录 CSV 导出）弹系统保存对话框
 *  - UA 去掉 Electron 标记，避免站点识别异常
 *  - 启动带 ?client=pc 标记：网页端登录页显示「授权码免密登录」入口
 *    （授权码在已登录的网页端工作台生成，5 分钟有效、一次性）
 */
const { app, BrowserWindow, Tray, Menu, shell, dialog, nativeImage, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');

// 允许用环境变量指向本地后端，便于开发调试（生产环境不设即为线上地址）
const APP_URL = process.env.LIMAOSOU_APP_URL || 'https://netdisk.limaosou.com';
const APP_NAME = '狸猫工具箱';
const ICON_PATH = path.join(__dirname, 'icon.png');
// Rust 哈希引擎（单遍 IO 同时算 MD5+SHA1）；缺失时自动回退到 Node 实现
const HASH_EXE = path.join(__dirname, 'bin', 'hash-tool.exe');

// 纯网页套壳不需要 GPU 加速，禁掉可避免部分机器（尤其远程/无独显环境）白屏或崩溃
app.disableHardwareAcceleration();

let mainWindow = null;
let tray = null;
let balloonShown = false;
let quitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // 再次双击 EXE：回到登录起点（未登录 → 登录界面含免登录框；已登录 → 自动进工作台）
    if (mainWindow) {
      mainWindow.webContents.loadURL(APP_URL + '/?client=pc').catch(() => {});
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }
  });

  function createWindow() {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 860,
      minWidth: 980,
      minHeight: 640,
      title: APP_NAME,
      icon: ICON_PATH,
      autoHideMenuBar: true,
      show: false,
      backgroundColor: '#f4f6fb',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    });

    // UA 去掉 Electron 标记
    const ua = mainWindow.webContents.getUserAgent().replace(/\sElectron\/[\d.]+/, '');
    mainWindow.webContents.setUserAgent(ua);

    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.on('page-title-updated', (e) => e.preventDefault());

    // ?client=pc：让网页端识别客户端环境，登录页显示「授权码免密登录」入口
    mainWindow.loadURL(APP_URL + '/?client=pc').catch(() => {
      const fallback =
        'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f4f6fb;color:#1d2433">' +
          '<div style="text-align:center"><div style="font-size:40px">🐱</div>' +
          '<h2>网络连接失败</h2><p style="color:#7a8499">请检查网络后重试</p>' +
          '<button onclick="location.reload()" style="padding:10px 24px;border:0;border-radius:8px;background:#3d6cff;color:#fff;font-size:14px;cursor:pointer">重新连接</button>' +
          '</div></body>'
        );
      mainWindow.loadURL(fallback);
    });

    // 站内新窗口放行，站外一律系统浏览器
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith(APP_URL)) {
        return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
      }
      shell.openExternal(url);
      return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith(APP_URL) && !url.startsWith('data:')) {
        e.preventDefault();
        shell.openExternal(url);
      }
    });

    // 下载（CSV 导出等）→ 系统保存对话框
    mainWindow.webContents.session.on('will-download', (event, item) => {
      const savePath = dialog.showSaveDialogSync({ defaultPath: item.getFilename() });
      if (savePath) {
        item.setSavePath(savePath);
      } else {
        event.preventDefault();
      }
    });

    // 关闭 = 隐藏到托盘
    mainWindow.on('close', (e) => {
      if (!quitting) {
        e.preventDefault();
        mainWindow.hide();
        if (!balloonShown && process.platform === 'win32' && tray) {
          tray.displayBalloon({
            icon: nativeImage.createFromPath(ICON_PATH),
            title: APP_NAME,
            content: '程序已最小化到系统托盘，从托盘图标可重新打开或退出。'
          });
          balloonShown = true;
        }
      }
    });
    mainWindow.on('closed', () => { mainWindow = null; });
  }

  function showMain() {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }
  }

  function createTray() {
    const icon = nativeImage.createFromPath(ICON_PATH).resize({ width: 32, height: 32 });
    tray = new Tray(icon);
    tray.setToolTip(APP_NAME);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开 ' + APP_NAME, click: showMain },
      { type: 'separator' },
      {
        label: '退出',
        click: () => { quitting = true; app.quit(); }
      }
    ]));
    tray.on('double-click', showMain);
    tray.on('click', showMain);
  }

  // ---------- 本地大文件哈希（生成秒传链接用，2026-11-16） ----------
  // 优先调用 Rust 引擎 bin/hash-tool.exe（单遍 IO 同时算 MD5+SHA1）；
  // 引擎缺失或异常时回退纯 Node 实现，保证功能不会因打包遗漏而失效。
  function hashWithNode(paths, onProgress) {
    return new Promise((resolve) => {
      const results = [];
      let i = 0;
      const next = () => {
        if (i >= paths.length) return resolve(results);
        const p = paths[i++];
        const name = path.basename(p);
        const push = (r) => {
          results.push(r);
          if (onProgress) onProgress({ type: 'file-done', index: i - 1, done: i, total: paths.length, result: r });
        };
        try {
          const size = fs.statSync(p).size;
          const md5 = crypto.createHash('md5');
          const sha1 = crypto.createHash('sha1');
          const stream = fs.createReadStream(p, { highWaterMark: 8 * 1024 * 1024 });
          let done = 0;
          let nextReport = 64 * 1024 * 1024;
          stream.on('data', (chunk) => {
            md5.update(chunk);
            sha1.update(chunk);
            done += chunk.length;
            if (done >= nextReport) {
              if (onProgress) onProgress({ type: 'progress', index: i - 1, done, total: size });
              nextReport = done + 64 * 1024 * 1024;
            }
          });
          stream.on('end', () => {
            push({ ok: true, path: p, name, size, md5: md5.digest('hex'), sha1: sha1.digest('hex') });
            next();
          });
          stream.on('error', (e) => {
            push({ ok: false, path: p, name, error: String(e.message || e) });
            next();
          });
        } catch (e) {
          push({ ok: false, path: p, name, error: String(e.message || e) });
          next();
        }
      };
      next();
    });
  }

  function hashWithRust(paths, onProgress) {
    return new Promise((resolve, reject) => {
      const child = spawn(HASH_EXE, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let outBuf = '';
      let errBuf = '';
      const results = [];
      let idx = 0;
      child.stdout.on('data', (chunk) => {
        outBuf += chunk.toString('utf8');
        let nl;
        while ((nl = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, nl).trim();
          outBuf = outBuf.slice(nl + 1);
          if (!line) continue;
          try {
            const r = JSON.parse(line);
            results.push(r);
            idx += 1;
            if (onProgress) onProgress({ type: 'file-done', index: idx - 1, done: idx, total: paths.length, result: r });
          } catch (_) { /* 忽略坏行 */ }
        }
      });
      child.stderr.on('data', (chunk) => {
        errBuf += chunk.toString('utf8');
        let nl;
        while ((nl = errBuf.indexOf('\n')) >= 0) {
          const line = errBuf.slice(0, nl).trim();
          errBuf = errBuf.slice(nl + 1);
          const m = /^progress (\d+) (\d+)$/.exec(line);
          if (m && onProgress) {
            onProgress({ type: 'progress', index: idx, done: Number(m[1]), total: Number(m[2]) });
          }
        }
      });
      child.on('error', reject);
      child.on('close', () => resolve(results));
      for (const p of paths) child.stdin.write(JSON.stringify(p) + '\n');
      child.stdin.end();
    });
  }

  ipcMain.handle('local-hash:pick', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const res = await dialog.showOpenDialog(win, {
      title: '选择要生成秒传链接的文件（可多选）',
      properties: ['openFile', 'multiSelections'],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('local-hash:run', async (event, paths) => {
    if (!Array.isArray(paths) || !paths.length) return [];
    const wc = event.sender;
    const send = (payload) => { if (!wc.isDestroyed()) wc.send('local-hash:progress', payload); };
    if (fs.existsSync(HASH_EXE)) {
      try {
        return await hashWithRust(paths, send);
      } catch (_) { /* 引擎异常则回退 Node */ }
    }
    return hashWithNode(paths, send);
  });

  app.whenReady().then(() => {
    // 通知与剪贴板权限放行（为后续任务完成通知预留）
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
      cb(permission === 'notifications' || permission === 'clipboard-sanitized-write');
    });
    createWindow();
    createTray();
  });

  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { /* 常驻托盘，不随窗口退出 */ });
  app.on('activate', () => { if (!mainWindow) createWindow(); });
}

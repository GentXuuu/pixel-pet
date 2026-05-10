const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const dataPath = path.join(app.getPath('userData'), 'pixel-pet-data.json');

const defaultData = {
  habits: [
    { text: 'Zotero精读文献', completeCount: 0 },
    { text: '整理R脚本注释', completeCount: 0 },
    { text: '检查AutoDL/Mac运行状态', completeCount: 0 },
    { text: '专注核心研究25分钟', completeCount: 0 },
    { text: '肩颈拉伸3分钟', completeCount: 0 },
    { text: '复盘模型进度', completeCount: 0 },
  ],
  customTimes: ['13:00', '14:00', '15:00', '16:00', '17:00'],
  petScale: 80,
  dailyTasks: {},
  history: {},
};

function loadData() {
  try {
    if (fs.existsSync(dataPath)) {
      const raw = fs.readFileSync(dataPath, 'utf-8');
      return { ...defaultData, ...JSON.parse(raw) };
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(defaultData));
}

function saveData(data) {
  try { fs.writeFileSync(dataPath, JSON.stringify(data, null, 2), 'utf-8'); return true; }
  catch (e) { return false; }
}

function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4, 0);
  function px(x, y, r, g, b, a) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const i = (y * size + x) * 4; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
  }
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 3; dx++) { px(3 + dx, 2 + dy, 0, 0, 0, 255); }
    for (let dx = 0; dx < 3; dx++) { px(10 + dx, 2 + dy, 0, 0, 0, 255); }
  }
  for (let y = 5; y < 13; y++)
    for (let x = 4; x < 12; x++)
      if (Math.pow((x - 7.5) / 3.5, 2) + Math.pow((y - 8.5) / 3.5, 2) < 0.85) px(x, y, 0, 0, 0, 255);
  px(6, 7, 0, 0, 0, 0); px(7, 7, 0, 0, 0, 0);
  px(9, 7, 0, 0, 0, 0); px(10, 7, 0, 0, 0, 0);
  const img = nativeImage.createFromBuffer(buf, { width: size, height: size });
  if (process.platform === 'darwin') img.setTemplateImage(true);
  return img;
}

let mainWindow = null;
let tray = null;
let dragStartScreen = null;
let dragStartWin = null;

const COLLAPSED = { width: 250, height: 270 };
const EXPANDED  = { width: 480, height: 440 };

function createWindow() {
  mainWindow = new BrowserWindow({
    width: COLLAPSED.width,
    height: COLLAPSED.height,
    x: screen.getPrimaryDisplay().workAreaSize.width - COLLAPSED.width - 40,
    y: 80,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    type: process.platform === 'darwin' ? 'panel' : 'toolbar',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.loadFile('index.html');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (process.platform === 'darwin') { app.dock.hide(); mainWindow.setHasShadow(false); }
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Pixel Pet');
  const menu = Menu.buildFromTemplate([
    { label: '显示/隐藏', click: () => mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show() },
    { type: 'separator' },
    { label: '退出', click: () => { mainWindow.destroy(); app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show());
}

ipcMain.handle('load-data', () => loadData());
ipcMain.handle('save-data', (_e, data) => saveData(data));

ipcMain.handle('expand-panel', () => {
  const [x, y] = mainWindow.getPosition();
  mainWindow.setSize(EXPANDED.width, EXPANDED.height);
  mainWindow.setPosition(x, y);
});

ipcMain.handle('collapse-panel', () => {
  const [x, y] = mainWindow.getPosition();
  mainWindow.setSize(COLLAPSED.width, COLLAPSED.height);
  mainWindow.setPosition(x, y);
});

ipcMain.on('start-drag', (_e, screenX, screenY) => {
  dragStartScreen = { x: screenX, y: screenY };
  dragStartWin = mainWindow.getPosition();
});

ipcMain.on('move-drag', (_e, screenX, screenY) => {
  if (!dragStartScreen || !dragStartWin) return;
  mainWindow.setPosition(dragStartWin[0] + (screenX - dragStartScreen.x), dragStartWin[1] + (screenY - dragStartScreen.y));
});

ipcMain.on('resize-window', (_e, w, h) => {
  if (!mainWindow) return;
  const [x, y] = mainWindow.getPosition();
  mainWindow.setContentSize(Math.round(w), Math.round(h));
  mainWindow.setPosition(x, y);
});

app.whenReady().then(() => { createWindow(); createTray(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (tray) tray.destroy(); });

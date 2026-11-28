'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5273';
const SMOKE = process.argv.includes('--smoke');
const FORCE_DIST = process.argv.includes('--dist');
const SMOKE_EXPECT = (process.argv.find((arg) => arg.startsWith('--smoke-expect=')) || '').slice('--smoke-expect='.length);
const SMOKE_SAVE_PATH = SMOKE && process.env.SPOTFIRE_SMOKE_SAVE_PATH
  ? path.resolve(process.env.SPOTFIRE_SMOKE_SAVE_PATH)
  : '';
const SMOKE_OPEN_PATH = SMOKE && process.env.SPOTFIRE_SMOKE_OPEN_PATH
  ? path.resolve(process.env.SPOTFIRE_SMOKE_OPEN_PATH)
  : '';
const isMac = process.platform === 'darwin';
const ANALYSIS_FILTER = [{ name: 'Spotfire Analysis', extensions: ['dxp'] }];
const OPEN_ANALYSIS_FILTERS = [
  { name: 'Spotfire Analysis', extensions: ['dxp'] },
  { name: 'JSON (including legacy .dxp.json)', extensions: ['json'] },
];

app.setName('Spotfire Studio');
app.setAppUserModelId('com.spotfire.studio');

let mainWindow = null;
let pendingOpenPath = analysisArgument(process.argv);

function analysisArgument(argv) {
  const candidates = argv.slice(1).filter((arg) => arg && !arg.startsWith('-'));
  for (const candidate of candidates) {
    const clean = candidate.replace(/^"|"$/g, '');
    if (/\.(dxp|dxp\.json)$/i.test(clean)) return path.resolve(clean);
  }
  return null;
}

function isReachable(url) {
  return new Promise((resolve) => {
    const request = http.get(url, { timeout: 900 }, (response) => {
      response.resume();
      resolve((response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 500);
    });
    request.on('timeout', () => {
      request.destroy();
      resolve(false);
    });
    request.on('error', () => resolve(false));
  });
}

function safeName(name, fallback) {
  const base = path.basename(String(name || fallback));
  const clean = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim();
  return clean || fallback;
}

function ensureExtension(filePath, extension) {
  const lower = filePath.toLowerCase();
  if (extension === '.dxp' && lower.endsWith('.dxp.json')) return `${filePath.slice(0, -'.json'.length)}.dxp`;
  if (lower.endsWith(extension)) return filePath;
  return `${filePath}${extension}`;
}

async function readAnalysis(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  return { filePath, name: path.basename(filePath), content };
}

async function sendOpenFile(filePath) {
  if (!filePath) return;
  try {
    const payload = await readAnalysis(filePath);
    if (!mainWindow || mainWindow.webContents.isLoading()) {
      pendingOpenPath = filePath;
      return;
    }
    mainWindow.webContents.send('desktop:open-file', payload);
    if (!SMOKE) mainWindow.show();
    mainWindow.focus();
  } catch (error) {
    dialog.showErrorBox('Could not open analysis', `${filePath}\n\n${error.message}`);
  }
}

function sendCommand(command) {
  if (!mainWindow || mainWindow.webContents.isLoading()) return;
  mainWindow.webContents.send('desktop:command', command);
}

function buildMenu() {
  const devItems = app.isPackaged
    ? []
    : [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }];

  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Analysis…', accelerator: 'CmdOrCtrl+O', click: () => sendCommand('open-analysis') },
        { label: 'Save Analysis…', accelerator: 'CmdOrCtrl+S', click: () => sendCommand('save-analysis') },
        { label: 'Export Filtered CSV…', accelerator: 'CmdOrCtrl+Shift+E', click: () => sendCommand('export-csv') },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        ...devItems,
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
    ...(isMac ? [{ role: 'help', submenu: [{ role: 'about' }] }] : []),
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function lockDownWebContents(contents) {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function registerIpc() {
  ipcMain.handle('desktop:take-pending-open', async () => {
    if (!pendingOpenPath) return null;
    const filePath = pendingOpenPath;
    pendingOpenPath = null;
    return readAnalysis(filePath);
  });

  ipcMain.handle('desktop:open-analysis', async () => {
    if (SMOKE_OPEN_PATH) return readAnalysis(SMOKE_OPEN_PATH);
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Spotfire Analysis',
      properties: ['openFile'],
      filters: OPEN_ANALYSIS_FILTERS,
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return readAnalysis(result.filePaths[0]);
  });

  ipcMain.handle('desktop:save-analysis', async (_event, content, suggestedName) => {
    if (typeof content !== 'string') throw new Error('Invalid analysis payload.');
    let filePath = SMOKE_SAVE_PATH;
    if (!filePath) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Spotfire Analysis',
        defaultPath: path.join(app.getPath('documents'), safeName(suggestedName, 'analysis.dxp')),
        filters: ANALYSIS_FILTER,
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      filePath = ensureExtension(result.filePath, '.dxp');
    }
    await fs.writeFile(filePath, content, 'utf8');
    return { canceled: false, filePath };
  });

  ipcMain.handle('desktop:export-csv', async (_event, content, suggestedName) => {
    if (typeof content !== 'string') throw new Error('Invalid CSV payload.');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Filtered Rows',
      defaultPath: path.join(app.getPath('documents'), safeName(suggestedName, 'analysis-filtered.csv')),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const filePath = ensureExtension(result.filePath, '.csv');
    await fs.writeFile(filePath, content, 'utf8');
    return { canceled: false, filePath };
  });

  ipcMain.handle('desktop:open-layer', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Map Layer',
      properties: ['openFile'],
      filters: [{ name: 'GeoJSON', extensions: ['geojson', 'json'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return readAnalysis(result.filePaths[0]);
  });
}

async function createWindow() {
  const reachable = !app.isPackaged && !FORCE_DIST ? await isReachable(DEV_URL) : false;
  const useDevServer = !app.isPackaged && !FORCE_DIST && reachable;
  console.log(`[desktop] packaged=${app.isPackaged} forceDist=${FORCE_DIST} devReachable=${reachable}`);

  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    title: 'Spotfire Studio',
    backgroundColor: '#eef1f4',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!SMOKE) mainWindow.show();
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL();
    if (url === current) return;
    if (url.startsWith('file://') || url.startsWith(DEV_URL)) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });

  mainWindow.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error(`[desktop] load failed (${code}): ${description} — ${url}`);
    if (SMOKE) app.exit(1);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (useDevServer) {
    console.log(`[desktop] loading development server ${DEV_URL}`);
    await mainWindow.loadURL(DEV_URL);
  } else {
    const file = path.join(__dirname, '..', 'dist', 'index.html');
    console.log(`[desktop] loading packaged UI ${file}`);
    await mainWindow.loadFile(file);
  }

  if (SMOKE) runSmokeTest(mainWindow);
}

async function runSmokeTest(win) {
  try {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    if (win.isDestroyed()) return;

    const fileMenu = Menu.getApplicationMenu()?.items.find((item) => item.label === 'File');
    const menuClick = (label) => {
      const item = fileMenu?.submenu?.items.find((entry) => entry.label.startsWith(label));
      if (!item) throw new Error(`Smoke could not find File → ${label}`);
      item.click();
    };

    if (SMOKE_OPEN_PATH) {
      menuClick('Open Analysis');
      await new Promise((resolve) => setTimeout(resolve, 600));
    }

    if (SMOKE_SAVE_PATH) {
      await fs.unlink(SMOKE_SAVE_PATH).catch(() => {});
      menuClick('Save Analysis');
      for (let attempt = 0; attempt < 25; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const exists = await fs.stat(SMOKE_SAVE_PATH).then(() => true).catch(() => false);
        if (exists) break;
      }
    }

    const report = await win.webContents.executeJavaScript(`(() => ({
      title: document.title,
      dataset: document.querySelector('.title-ds')?.textContent ?? null,
      tabs: document.querySelectorAll('.tab').length,
      vizzes: document.querySelectorAll('.viz-card').length,
      find: !!document.querySelector('.find-btn'),
      desktop: !!window.desktop,
      map: [...document.querySelectorAll('svg text')].map((node) => node.textContent).find((text) => text.startsWith('Basemap:')) ?? null,
      status: document.querySelector('.statusbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? null
    }))()`);

    let saved = null;
    if (SMOKE_SAVE_PATH) {
      const content = await fs.readFile(SMOKE_SAVE_PATH, 'utf8').catch(() => null);
      if (content) saved = JSON.parse(content);
    }

    console.log(`[smoke] ${JSON.stringify({ report, saved: saved ? { dataset: saved.dataset?.name, rows: saved.dataset?.rows?.length, pages: saved.pages?.length } : null })}`);

    const expectedDataset = SMOKE_EXPECT || 'Retail Sales';
    const ok =
      typeof report.title === 'string' &&
      report.title.includes('Spotfire') &&
      report.desktop === true &&
      report.dataset === expectedDataset &&
      report.tabs >= 1 &&
      report.vizzes >= 1 &&
      report.find === true &&
      (!SMOKE_SAVE_PATH || (saved?.dataset?.rows?.length > 0 && saved?.pages?.length > 0));

    setTimeout(() => app.exit(ok ? 0 : 1), 150);
  } catch (error) {
    console.error('[smoke] failed', error);
    app.exit(1);
  }
}

const gotLock = SMOKE ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const filePath = analysisArgument(commandLine);
    if (filePath) {
      if (mainWindow && !mainWindow.webContents.isLoading()) void sendOpenFile(filePath);
      else pendingOpenPath = filePath;
    }
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (mainWindow && !mainWindow.webContents.isLoading()) void sendOpenFile(filePath);
    else pendingOpenPath = filePath;
  });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    registerIpc();
    buildMenu();
    await createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('web-contents-created', (_event, contents) => lockDownWebContents(contents));

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}

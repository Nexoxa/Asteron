'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5273';
const SMOKE = process.argv.includes('--smoke');
const FORCE_DIST = process.argv.includes('--dist');
const SMOKE_EXPECT = (process.argv.find((arg) => arg.startsWith('--smoke-expect=')) || '').slice('--smoke-expect='.length);
const SMOKE_SAVE_PATH = SMOKE && process.env.ASTERON_SMOKE_SAVE_PATH
  ? path.resolve(process.env.ASTERON_SMOKE_SAVE_PATH)
  : '';
const SMOKE_OPEN_PATH = SMOKE && process.env.ASTERON_SMOKE_OPEN_PATH
  ? path.resolve(process.env.ASTERON_SMOKE_OPEN_PATH)
  : '';
const SMOKE_LAYER_PATH = SMOKE && process.env.ASTERON_SMOKE_LAYER_PATH
  ? path.resolve(process.env.ASTERON_SMOKE_LAYER_PATH)
  : '';
const SMOKE_CLEAN = SMOKE && !!process.env.ASTERON_SMOKE_CLEAN;
const SMOKE_TRANSFORM = SMOKE && !!process.env.ASTERON_SMOKE_TRANSFORM;
const SMOKE_APPEND = SMOKE && !!process.env.ASTERON_SMOKE_APPEND;
const LAYER_FILTERS = [
  { name: 'Map layers', extensions: ['geojson', 'json', 'shp'] },
  { name: 'GeoJSON', extensions: ['geojson', 'json'] },
  { name: 'ESRI Shapefile', extensions: ['shp'] },
  { name: 'All files', extensions: ['*'] },
];
const isMac = process.platform === 'darwin';
const ANALYSIS_FILTER = [{ name: 'Asteron Analysis', extensions: ['asteron'] }];
const OPEN_ANALYSIS_FILTERS = [
  { name: 'Asteron Analysis', extensions: ['asteron'] },
  { name: 'Earlier analyses', extensions: ['dxp'] },
  { name: 'JSON', extensions: ['json'] },
];

app.setName('Asteron');
app.setAppUserModelId('com.nexoxa.asteron');

let mainWindow = null;
let pendingOpenPath = analysisArgument(process.argv);

function analysisArgument(argv) {
  const candidates = argv.slice(1).filter((arg) => arg && !arg.startsWith('-'));
  for (const candidate of candidates) {
    const clean = candidate.replace(/^"|"$/g, '');
    if (/\.(asteron|dxp|dxp\.json)$/i.test(clean)) return path.resolve(clean);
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
  if (lower.endsWith(extension)) return filePath;
  return `${filePath}${extension}`;
}

async function readAnalysis(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  return { filePath, name: path.basename(filePath), content };
}

// The layer picker can hand over a .shp alone; its .dbf and .prj sidecars are
// looked up next to it (case-insensitively) so attributes and projection travel
// with the shapes. The renderer receives the raw bytes and parses them there, so
// the desktop and browser paths share one parser, one name and one error message.
async function readLayerFiles(selectedPaths) {
  const files = [];
  for (const filePath of selectedPaths) {
    files.push({ name: path.basename(filePath), data: new Uint8Array(await fs.readFile(filePath)).buffer });
    if (!/\.shp$/i.test(filePath)) continue;
    const base = path.basename(filePath, path.extname(filePath)).toLowerCase();
    const directory = path.dirname(filePath);
    const entries = await fs.readdir(directory).catch(() => []);
    for (const extension of ['dbf', 'prj']) {
      const sidecar = entries.find((entry) => entry.toLowerCase() === `${base}.${extension}`);
      if (!sidecar) continue;
      const data = await fs.readFile(path.join(directory, sidecar));
      files.push({ name: sidecar, data: new Uint8Array(data).buffer });
    }
  }
  return files;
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
      title: 'Open Asteron Analysis',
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
        title: 'Save Asteron Analysis',
        defaultPath: path.join(app.getPath('documents'), safeName(suggestedName, 'analysis.asteron')),
        filters: ANALYSIS_FILTER,
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      filePath = ensureExtension(result.filePath, '.asteron');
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
    let selected = SMOKE_LAYER_PATH ? [SMOKE_LAYER_PATH] : null;
    if (!selected) {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Open Map Layers',
        properties: ['openFile', 'multiSelections'],
        filters: LAYER_FILTERS,
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      selected = result.filePaths;
    }
    return { canceled: false, files: await readLayerFiles(selected) };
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
    title: 'Asteron',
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

    if (SMOKE_LAYER_PATH) {
      const opened = await win.webContents.executeJavaScript(`(() => {
        const file = [...document.querySelectorAll('.menubar button')].find((node) => node.textContent.trim() === 'File');
        file?.click();
        return !!file;
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const clicked = await win.webContents.executeJavaScript(`(() => {
        const item = [...document.querySelectorAll('.menu-pop button, [role=menu] button')]
          .find((node) => /(Load|Replace) map layer/.test(node.textContent));
        item?.click();
        return item?.textContent?.trim() ?? null;
      })()`);
      console.log(`[smoke-layer] path=${SMOKE_LAYER_PATH} file=${opened} item=${JSON.stringify(clicked)}`);
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const pill = await win.webContents.executeJavaScript(
          `[...document.querySelectorAll('.ds-pill')].map((node) => node.textContent.trim()).find((text) => text.startsWith('Layer:')) ?? null`
        );
        if (pill) break;
      }
    }

    let cleanHeaders = null;
    if (SMOKE_CLEAN) {
      await win.webContents.executeJavaScript(`(() => {
        const file = [...document.querySelectorAll('.menubar button')].find((node) => node.textContent.trim() === 'File');
        file?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await win.webContents.executeJavaScript(`(() => {
        const item = [...document.querySelectorAll('.menu-pop button')].find((node) => node.textContent.startsWith('Clean data'));
        item?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      cleanHeaders = await win.webContents.executeJavaScript(`(async () => {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const change = (element, value) => {
          const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
          setter.call(element, value);
          element.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const selects = () => [...document.querySelectorAll('.modal select')];
        change(selects()[0], 'date-part');
        await wait(150);
        change(selects()[1], 'Ship Date');
        await wait(150);
        change(selects()[2], 'month');
        await wait(150);
        const add = document.querySelector('.clean-add button');
        add?.click();
        await wait(150);
        add?.click();
        await wait(250);
        return [...document.querySelectorAll('.calc-table th')].map((cell) => cell.textContent.trim());
      })()`);
      console.log(`[smoke-clean] headers ${JSON.stringify(cleanHeaders)}`);
      await win.webContents.executeJavaScript(`(() => {
        const apply = [...document.querySelectorAll('.modal-foot button')].find((button) => button.textContent.startsWith('Apply'));
        apply?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
    }

    let appendRows = 0;
    let transformHeaders = null;
    if (SMOKE_TRANSFORM) {
      await win.webContents.executeJavaScript(`(() => {
        const file = [...document.querySelectorAll('.menubar button')].find((node) => node.textContent.trim() === 'File');
        file?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await win.webContents.executeJavaScript(`(() => {
        const item = [...document.querySelectorAll('.menu-pop button')].find((node) => node.textContent.startsWith('Transform data'));
        item?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      transformHeaders = await win.webContents.executeJavaScript(`(async () => {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const input = [...document.querySelectorAll('.modal input')].find((node) => /New name/i.test(node.parentElement?.textContent ?? ''));
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, 'Order ref');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(200);
        const add = document.querySelector('.clean-add button');
        add?.click();
        await wait(250);
        return [...document.querySelectorAll('.calc-table th')].map((cell) => cell.textContent.trim());
      })()`);
      console.log(`[smoke-transform] headers ${JSON.stringify(transformHeaders)}`);
      await win.webContents.executeJavaScript(`(() => {
        const apply = [...document.querySelectorAll('.modal-foot button')].find((button) => button.textContent.startsWith('Apply'));
        apply?.click();
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
    }

    if (SMOKE_APPEND) {
      await win.webContents.executeJavaScript(`(() => { [...document.querySelectorAll('.menubar button')].find((node) => node.textContent.trim() === 'File')?.click(); })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await win.webContents.executeJavaScript(`(() => { [...document.querySelectorAll('.menu-pop button')].find((node) => node.textContent.startsWith('Add reference table'))?.click(); })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const reference = await win.webContents.executeJavaScript(`(async () => {
        const cards = [...document.querySelectorAll('.sample-card')];
        cards[1]?.click();
        await new Promise((resolve) => setTimeout(resolve, 600));
        return document.querySelector('.statusbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? '';
      })()`);
      console.log(`[smoke-append] reference ${JSON.stringify(String(reference).slice(0, 80))}`);
      await win.webContents.executeJavaScript(`(() => { [...document.querySelectorAll('.menubar button')].find((node) => node.textContent.trim() === 'File')?.click(); })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await win.webContents.executeJavaScript(`(() => { [...document.querySelectorAll('.menu-pop button')].find((node) => node.textContent.startsWith('Transform data'))?.click(); })()`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const appended = await win.webContents.executeJavaScript(`(async () => {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        const change = (element, value) => { setter.call(element, value); element.dispatchEvent(new Event('change', { bubbles: true })); };
        change(document.querySelectorAll('.modal select')[0], 'append');
        await wait(250);
        const tableSelect = [...document.querySelectorAll('.modal select')]
          .find((node) => (node.parentElement?.textContent ?? '').startsWith('Reference table'));
        change(tableSelect, tableSelect.options[0].value);
        await wait(250);
        document.querySelector('.clean-add button')?.click();
        await wait(300);
        const preview = [...document.querySelectorAll('.calc-preview-head span')].map((node) => node.textContent.trim());
        [...document.querySelectorAll('.modal-foot button')].find((node) => node.textContent.startsWith('Apply'))?.click();
        await wait(600);
        return { preview, status: document.querySelector('.statusbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? '' };
      })()`);
      console.log('[smoke-append] ' + JSON.stringify(appended));
      const count = String(appended.status).match(/Transformed · ([\d,]+) rows/)?.[1] ?? '0';
      appendRows = Number(count.replace(/,/g, ''));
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
      layer: [...document.querySelectorAll('.ds-pill')].map((node) => node.textContent.trim()).find((text) => text.startsWith('Layer:')) ?? null,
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
      report.title.includes('Asteron') &&
      report.desktop === true &&
      report.dataset === expectedDataset &&
      report.tabs >= 1 &&
      report.vizzes >= 1 &&
      report.find === true &&
      (!SMOKE_SAVE_PATH || (saved?.dataset?.rows?.length > 0 && saved?.pages?.length > 0)) &&
      (!SMOKE_LAYER_PATH ||
        (String(report.layer ?? '').startsWith('Layer:') &&
          String(report.map ?? '').includes('ESRI Shapefile') &&
          String(report.status ?? '').includes('3 polygons with attributes NAME, REGION'))) &&
      (!SMOKE_CLEAN ||
        (Array.isArray(cleanHeaders) &&
          cleanHeaders.filter((header) => /\(prepared/.test(header)).length === 2 &&
          new Set(cleanHeaders).size === cleanHeaders.length &&
          String(report.status ?? '').includes('2 steps recorded in lineage'))) &&
      (!SMOKE_TRANSFORM ||
        (Array.isArray(transformHeaders) &&
          transformHeaders.includes('Order ref') &&
          !transformHeaders.includes('Order') &&
          String(report.status ?? '').includes('Transformed') &&
          String(report.status ?? '').includes('1 step recorded in lineage'))) &&
      (!SMOKE_APPEND ||
        (appendRows > 950 && String(report.status ?? '').includes('Transformed') &&
          String(report.status ?? '').includes('1 step recorded in lineage')));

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

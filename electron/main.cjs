'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell, screen } = require('electron');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { addRecent, parseRecent, removeRecent } = require('./recentFiles.cjs');
const { parseWindowState, restoreBounds } = require('./windowState.cjs');

const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5273';
const SMOKE = process.argv.includes('--smoke');
const PARITY = process.argv.includes('--parity');
const FORCE_DIST = process.argv.includes('--dist');
const HEADLESS = SMOKE || PARITY;
const SMOKE_EXPECT = (process.argv.find((arg) => arg.startsWith('--smoke-expect=')) || '').slice('--smoke-expect='.length);
const SMOKE_SAVE_PATH = SMOKE && process.env.ASTERON_SMOKE_SAVE_PATH
  ? path.resolve(process.env.ASTERON_SMOKE_SAVE_PATH)
  : '';
const PARITY_OPEN_PATH = process.env.ASTERON_PARITY_OPEN
  ? path.resolve(process.env.ASTERON_PARITY_OPEN)
  : '';
const PARITY_SAVE_PATH = process.env.ASTERON_PARITY_SAVE
  ? path.resolve(process.env.ASTERON_PARITY_SAVE)
  : '';
const PARITY_FIXTURE = path.join(__dirname, '..', 'test', 'fixtures', 'desktop-parity.asteron');
// The synthetic fixture ships with the source tree, not the installer. A
// packaged parity run therefore names its document with ASTERON_PARITY_OPEN.
let parityOpenPath = PARITY_OPEN_PATH || (app.isPackaged ? '' : PARITY_FIXTURE);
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

// The parity and smoke checks use a temporary profile, so a verification run
// cannot overwrite the tester's recent list or window position.
if (process.env.ASTERON_USER_DATA) app.setPath('userData', path.resolve(process.env.ASTERON_USER_DATA));

const RECENT_FILE = 'recent-analyses.json';
const WINDOW_STATE_FILE = 'window-state.json';

let mainWindow = null;
let pendingOpenPath = analysisArgument(process.argv);
let recentAnalyses = [];
let windowState = null;
let windowSaveTimer = null;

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

function paritySavePath() {
  return PARITY_SAVE_PATH || path.join(app.getPath('temp'), 'asteron-parity.asteron');
}

function userFilePath(name) {
  return path.join(app.getPath('userData'), name);
}

function loadRecentAnalyses() {
  try {
    recentAnalyses = parseRecent(fsSync.readFileSync(userFilePath(RECENT_FILE), 'utf8'));
  } catch {
    recentAnalyses = [];
  }
}

function saveRecentAnalyses() {
  try {
    fsSync.mkdirSync(app.getPath('userData'), { recursive: true });
    fsSync.writeFileSync(userFilePath(RECENT_FILE), JSON.stringify(recentAnalyses, null, 2), 'utf8');
  } catch (error) {
    console.error(`[desktop] could not save recent analyses: ${error.message}`);
  }
}

function recordRecent(filePath) {
  if (!filePath) return;
  const next = addRecent(recentAnalyses, path.resolve(filePath));
  if (next.join('\n') === recentAnalyses.join('\n')) return;
  recentAnalyses = next;
  saveRecentAnalyses();
  buildMenu();
}

function forgetRecent(filePath) {
  const next = removeRecent(recentAnalyses, filePath);
  if (next.length === recentAnalyses.length) return;
  recentAnalyses = next;
  saveRecentAnalyses();
  buildMenu();
}

function openRecent(filePath) {
  if (!fsSync.existsSync(filePath)) {
    forgetRecent(filePath);
    dialog.showErrorBox('Could not open analysis', `${filePath}\n\nThe file is no longer at this location.`);
    return;
  }
  void sendOpenFile(filePath);
}

function recentItems() {
  const entries = recentAnalyses.map((filePath) => ({
    label: path.basename(filePath),
    click: () => openRecent(filePath),
  }));
  if (!entries.length) entries.push({ label: 'No recent analyses', enabled: false });
  entries.push({ type: 'separator' });
  entries.push({
    label: 'Clear recent analyses',
    enabled: recentAnalyses.length > 0,
    click: () => {
      recentAnalyses = [];
      saveRecentAnalyses();
      buildMenu();
    },
  });
  return entries;
}

function loadWindowState() {
  try {
    return parseWindowState(fsSync.readFileSync(userFilePath(WINDOW_STATE_FILE), 'utf8'));
  } catch {
    return null;
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getNormalBounds();
  try {
    fsSync.mkdirSync(app.getPath('userData'), { recursive: true });
    fsSync.writeFileSync(
      userFilePath(WINDOW_STATE_FILE),
      JSON.stringify({ ...bounds, maximized: mainWindow.isMaximized() }, null, 2),
      'utf8'
    );
  } catch (error) {
    console.error(`[desktop] could not save window state: ${error.message}`);
  }
}

function scheduleWindowSave() {
  clearTimeout(windowSaveTimer);
  windowSaveTimer = setTimeout(saveWindowState, 400);
}

async function sendOpenFile(filePath) {
  if (!filePath) return;
  try {
    const payload = await readAnalysis(filePath);
    recordRecent(filePath);
    if (!mainWindow || mainWindow.webContents.isLoading()) {
      pendingOpenPath = filePath;
      return;
    }
    mainWindow.webContents.send('desktop:open-file', payload);
    if (!HEADLESS) mainWindow.show();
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
        { label: 'Open Recent', submenu: recentItems() },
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
    {
      label: 'Help',
      submenu: [{ label: 'About Asteron', accelerator: 'F1', click: () => sendCommand('about') }],
    },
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
  ipcMain.handle('desktop:info', async () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    packaged: app.isPackaged,
  }));

  ipcMain.handle('desktop:take-pending-open', async () => {
    if (!pendingOpenPath) return null;
    const filePath = pendingOpenPath;
    pendingOpenPath = null;
    const payload = await readAnalysis(filePath);
    recordRecent(filePath);
    return payload;
  });

  ipcMain.handle('desktop:open-analysis', async () => {
    if (SMOKE_OPEN_PATH) return readAnalysis(SMOKE_OPEN_PATH);
    if (PARITY && parityOpenPath) {
      const payload = await readAnalysis(parityOpenPath);
      recordRecent(parityOpenPath);
      return payload;
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Asteron Analysis',
      properties: ['openFile'],
      filters: OPEN_ANALYSIS_FILTERS,
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const payload = await readAnalysis(result.filePaths[0]);
    recordRecent(result.filePaths[0]);
    return payload;
  });

  ipcMain.handle('desktop:save-analysis', async (_event, content, suggestedName) => {
    if (typeof content !== 'string') throw new Error('Invalid analysis payload.');
    let filePath = SMOKE_SAVE_PATH || (PARITY ? paritySavePath() : '');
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
    recordRecent(filePath);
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

  windowState = loadWindowState();
  const workAreas = screen.getAllDisplays().map((display) => display.workArea);
  const startupBounds = restoreBounds(windowState, workAreas);
  console.log(`[desktop] window=${JSON.stringify({ ...startupBounds, maximized: windowState?.maximized === true })}`);

  mainWindow = new BrowserWindow({
    ...startupBounds,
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

  if (windowState?.maximized) mainWindow.maximize();

  mainWindow.once('ready-to-show', () => {
    saveWindowState();
    if (!HEADLESS) mainWindow.show();
  });

  mainWindow.on('resize', scheduleWindowSave);
  mainWindow.on('move', scheduleWindowSave);
  mainWindow.on('close', saveWindowState);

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

  console.log(`[desktop] bounds=${JSON.stringify(mainWindow.getBounds())} maximized=${mainWindow.isMaximized()}`);
  if (SMOKE) runSmokeTest(mainWindow);
  if (PARITY && !parityOpenPath) {
    console.error('[parity] set ASTERON_PARITY_OPEN to an .asteron file when running a packaged build');
    app.exit(1);
    return;
  }
  if (PARITY) runParityTest(mainWindow);
}

// Drives real Chromium input events through the desktop shell. The same
// renderer serves the browser, so filters, marking, drill-down, a dashboard
// action button, Find and the native Save/Open menu are exercised on the
// desktop path with the synthetic fixture in test/fixtures.
async function runParityTest(win) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const results = [];
  const js = (code) => win.webContents.executeJavaScript(code);
  const statusText = () => js(`document.querySelector('.statusbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`);
  const waitFor = async (expression, timeout = 5000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await js(expression)) return true;
      await wait(150);
    }
    return false;
  };
  const pointOf = (expression) => js(`(() => {
    const node = ${expression};
    if (!node) return null;
    node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  const clickAt = async (expression) => {
    const point = await pointOf(expression);
    if (!point) throw new Error(`Parity could not find a click target: ${expression}`);
    const x = Math.round(point.x);
    const y = Math.round(point.y);
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    await wait(350);
  };
  const press = async (keyCode, modifiers = []) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await wait(300);
  };
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`[parity] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  const card = (title) => `[...document.querySelectorAll('.viz-card')].find((item) => item.querySelector('.viz-title')?.textContent.includes(${JSON.stringify(title)}))`;

  try {
    await wait(1200);
    const fileMenu = Menu.getApplicationMenu()?.items.find((item) => item.label === 'File');
    const menuClick = (label) => {
      const item = fileMenu?.submenu?.items.find((entry) => entry.label.startsWith(label));
      if (!item) throw new Error(`Parity could not find File → ${label}`);
      item.click();
    };

    const currentFileMenu = () => Menu.getApplicationMenu()?.items.find((item) => item.label === 'File');
    const recentSubmenu = () => currentFileMenu()?.submenu?.items.find((item) => item.label === 'Open Recent')?.submenu;

    menuClick('Open Analysis');
    const loaded = await waitFor(`document.querySelectorAll('.tab').length === 2 && !!document.querySelector('.comp-action')`);
    check('Open Analysis loads a two-page document', loaded, await statusText());

    const before = await js(`({
      action: document.querySelector('.comp-action')?.textContent.trim() ?? null,
      tabs: document.querySelectorAll('.tab').length
    })`);
    check('dashboard action button renders', before.action === 'Open detail' && before.tabs === 2, JSON.stringify(before));

    await clickAt(`[...document.querySelectorAll('.fp-col')].find((col) => col.querySelector('.fp-col-name')?.textContent === 'Region')?.querySelector('.fp-check input')`);
    const filtered = await waitFor(`(document.querySelector('.statusbar')?.textContent ?? '').includes('6 of 12 rows')`, 2000);
    check('mouse click on a filter checkbox applies the filter', filtered, await statusText());

    await clickAt(`${card('Mark by category')}?.querySelector('svg g[style] rect')`);
    const marked = await waitFor(`(document.querySelector('.statusbar')?.textContent ?? '').includes('2 marked')`, 2000);
    check('mouse click on a bar marks the category rows', marked, await statusText());

    await clickAt(`${card('Drill by category')}?.querySelector('svg g[style] rect')`);
    const drilled = await js(`(() => {
      const node = ${card('Drill by category')};
      return {
        crumb: node?.querySelector('.drill-crumb')?.textContent.trim() ?? '',
        root: !!node?.querySelector('.drill-root')
      };
    })()`);
    check('mouse click on a drill bar opens the drill path', drilled.root && drilled.crumb.length > 0, JSON.stringify(drilled));

    await clickAt(`${card('Drill by category')}?.querySelector('.drill-root')`);
    const crumbAfterReset = await js(`!!${card('Drill by category')}?.querySelector('.drill-crumb')`);
    check('breadcrumb All resets the drill path', crumbAfterReset === false, `crumb present: ${crumbAfterReset}`);

    await clickAt(`document.querySelector('.comp-action')`);
    const activeTab = await js(`document.querySelector('.tab.active')?.textContent.trim() ?? ''`);
    check('action button opens the target page', activeTab.startsWith('Detail'), activeTab);

    await press('K', ['control']);
    const find = await js(`({
      open: !!document.querySelector('.find-panel'),
      focused: document.activeElement?.tagName ?? ''
    })`);
    check('Ctrl+K opens Find with keyboard focus', find.open && find.focused === 'INPUT', JSON.stringify(find));
    await press('Escape');
    const findClosed = await js(`!document.querySelector('.find-panel')`);
    check('Escape closes Find', findClosed, `closed: ${findClosed}`);

    const savePath = paritySavePath();
    await fs.unlink(savePath).catch(() => {});
    menuClick('Save Analysis');
    let savedText = null;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await wait(100);
      savedText = await fs.readFile(savePath, 'utf8').catch(() => null);
      if (savedText) break;
    }
    let saved = null;
    try {
      saved = savedText ? JSON.parse(savedText) : null;
    } catch {
      saved = null;
    }
    const filterSaved =
      saved?.filters?.Region?.kind === 'values' &&
      saved.filters.Region.values.length === 1 &&
      saved.filters.Region.values[0] === 'West';
    check(
      'File → Save Analysis writes the document',
      !!saved && saved.dataset?.rows?.length === 12 && saved.pages?.length === 2 && filterSaved,
      saved
        ? `rows=${saved.dataset?.rows?.length} pages=${saved.pages?.length} region=${JSON.stringify(saved.filters?.Region)}`
        : 'no file written'
    );

    const recentLabels = recentSubmenu()?.items.map((item) => item.label) ?? [];
    check(
      'native Open Recent lists the saved analysis',
      recentLabels.includes(path.basename(savePath)),
      JSON.stringify(recentLabels.slice(0, 4))
    );

    parityOpenPath = savePath;
    const recentItem = recentSubmenu()?.items.find((item) => item.label === path.basename(savePath));
    if (!recentItem) throw new Error('Parity could not find the saved analysis under File → Open Recent');
    recentItem.click();
    const reopenedReady = await waitFor(`(document.querySelector('.statusbar')?.textContent ?? '').includes('Opened 2 pages and 12 rows')`, 5000);
    const reopened = await js(`({
      status: document.querySelector('.statusbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? '',
      tabs: document.querySelectorAll('.tab').length,
      active: document.querySelector('.tab.active')?.textContent.trim() ?? '',
      action: !!document.querySelector('.comp-action')
    })`);
    const filterKept =
      reopened.status.includes('Opened 2 pages and 12 rows') &&
      reopened.status.includes('6 of 12 rows') &&
      reopened.status.includes('1 filter applied');
    check(
      'saved document reopens with pages, filters and components',
      reopenedReady && filterKept && reopened.tabs === 2 && reopened.active.startsWith('Overview') && reopened.action,
      JSON.stringify(reopened)
    );

    await clickAt(`[...document.querySelectorAll('.menubar .menu-title')].find((node) => node.textContent.trim() === 'Help')`);
    await clickAt(`[...document.querySelectorAll('.menu-pop .menu-item')].find((node) => node.textContent.includes('About this build'))`);
    const about = await js(`({
      open: !!document.querySelector('.modal.about'),
      heading: document.querySelector('.modal.about h3')?.textContent.trim() ?? '',
      runtime: [...document.querySelectorAll('.about-runtime')].map((node) => node.textContent.trim()).join(' · '),
      capabilities: document.querySelectorAll('.about-capabilities li').length,
      integration: document.querySelectorAll('.about-status.integration').length,
      notInstalled: document.querySelectorAll('.about-status.not-installed').length,
      focused: document.activeElement?.textContent?.trim() ?? ''
    })`);
    check(
      'mouse click on Help → About opens the installed build',
      about.open && about.heading === `Asteron ${app.getVersion()}` && about.focused === 'Close',
      JSON.stringify({ heading: about.heading, focused: about.focused })
    );
    check(
      'About reports the runtime and the eight desktop capabilities',
      about.capabilities === 8 &&
        about.runtime.includes('Windows desktop build') &&
        about.runtime.includes(`Electron ${process.versions.electron}`) &&
        about.integration === 1 &&
        about.notInstalled === 1,
      JSON.stringify({ runtime: about.runtime, capabilities: about.capabilities })
    );
    await press('Escape');
    const aboutClosed = await js(`!document.querySelector('.modal.about')`);
    check('Escape closes About', aboutClosed, `closed: ${aboutClosed}`);

    const windowFile = userFilePath(WINDOW_STATE_FILE);
    const savedWindow = JSON.parse(await fs.readFile(windowFile, 'utf8').catch(() => 'null'));
    // The saved state is the normal bounds, so a maximized window still matches.
    const bounds = win.getNormalBounds();
    check(
      'window size and position are remembered',
      savedWindow?.width === bounds.width && savedWindow?.height === bounds.height,
      JSON.stringify({ saved: savedWindow, current: bounds })
    );

    await clickAt(`[...document.querySelectorAll('.find-btn')].find((button) => button.textContent.includes('Guide'))`);
    const guideStart = await js(`({
      open: !!document.querySelector('.guide-bar'),
      progress: document.querySelector('.guide-progress')?.textContent.trim() ?? '',
      focused: document.activeElement?.classList.contains('guide-bar') ?? false
    })`);
    check('mouse click on Guide starts the guided tour', guideStart.open && guideStart.progress === 'Step 1 of 2' && guideStart.focused, JSON.stringify(guideStart));

    await clickAt(`[...document.querySelectorAll('.guide-bar .tbtn')].find((button) => button.textContent.trim() === 'Next')`);
    const guideNext = await js(`({
      progress: document.querySelector('.guide-progress')?.textContent.trim() ?? '',
      page: document.querySelector('.tab.active')?.textContent.trim() ?? '',
      finish: [...document.querySelectorAll('.guide-bar .tbtn')].some((button) => button.textContent.trim() === 'Finish')
    })`);
    check('mouse click on Next moves the guide to the second page', guideNext.progress === 'Step 2 of 2' && guideNext.page.startsWith('Detail') && guideNext.finish, JSON.stringify(guideNext));

    await clickAt(`document.querySelector('.guide-bar .icon-btn[aria-label="Exit guide"]')`);
    const guideClosed = await js(`!document.querySelector('.guide-bar')`);
    check('mouse click on Exit closes the guided tour', guideClosed, `closed: ${guideClosed}`);

    const passed = results.filter((result) => result.ok).length;
    const ok = passed === results.length;
    console.log(
      `[parity] ${JSON.stringify({
        pass: ok,
        passed,
        total: results.length,
        saved: saved ? { rows: saved.dataset?.rows?.length, pages: saved.pages?.length } : null,
        window: savedWindow,
      })}`
    );
    setTimeout(() => app.exit(ok ? 0 : 1), 150);
  } catch (error) {
    console.error('[parity] failed', error);
    console.log(`[parity] ${JSON.stringify({ pass: false, results })}`);
    app.exit(1);
  }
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

const gotLock = HEADLESS ? true : app.requestSingleInstanceLock();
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
    loadRecentAnalyses();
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

/**
 * Facts about the installed build and the desktop capabilities this issue
 * covers. The About dialog reports them as they are: a missing extension
 * runtime is named, not implied.
 */
export type DesktopInfo = {
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  packaged: boolean;
};

export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export type CapabilityStatus = 'built-in' | 'integration' | 'not-installed';

export const STATUS_LABELS: Record<CapabilityStatus, string> = {
  'built-in': 'Built in',
  integration: 'Integration-backed',
  'not-installed': 'Not installed',
};

export const ABOUT_CAPABILITIES: { name: string; status: CapabilityStatus; detail: string }[] = [
  {
    name: 'Windows desktop analyst experience',
    status: 'built-in',
    detail: 'Native menus, file dialogs, single-instance opening, .asteron file association, remembered window and recent analyses.',
  },
  {
    name: 'Advanced analytical authoring',
    status: 'built-in',
    detail: 'Editing and viewing modes, multi-page dashboards, text areas, components, bookmarks and undo/redo.',
  },
  {
    name: 'Data preparation',
    status: 'built-in',
    detail: 'Clean, transform and join steps with a live preview and recorded lineage.',
  },
  {
    name: 'Visualization creation',
    status: 'built-in',
    detail: '29 chart types, a properties dialog, dashboard components and reusable page templates.',
  },
  {
    name: 'Statistical analysis',
    status: 'built-in',
    detail: 'Descriptive statistics, hypothesis tests, regression, time series and local models.',
  },
  {
    name: 'Scripting and data functions',
    status: 'integration',
    detail: 'Python, R and enterprise R run on an external service you control; the local library stores snippets only.',
  },
  {
    name: 'Analysis configuration',
    status: 'built-in',
    detail: 'Pages, filters, parameters, map layers, bookmarks, alerts and reports save in the portable .asteron document.',
  },
  {
    name: 'Extension support according to the installed version',
    status: 'not-installed',
    detail: 'The chart registry is the extension seam. The Mods SDK and packaged visual components are not shipped in this build.',
  },
];

const PLATFORM_NAMES: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

/** A plain label for the running client, for example "Windows desktop build". */
export function platformLabel(info: DesktopInfo | null): string {
  if (!info) return 'Browser build';
  return `${PLATFORM_NAMES[info.platform] ?? info.platform} desktop build`;
}

/** Runtime versions in one line; the browser has no native shell to report. */
export function runtimeSummary(info: DesktopInfo | null): string {
  if (!info) return 'No native shell · local session';
  const mode = info.packaged ? 'installed package' : 'development build';
  return `Electron ${info.electron} · Chromium ${info.chrome} · Node ${info.node} · ${mode}`;
}

import type {
  DashboardAction,
  DocumentParameter,
  Page,
  PageComponent,
  SideTab,
} from './types';
import { checkEmbedUrl } from './embed';

export const PANEL_LABELS: Record<SideTab, string> = {
  filters: 'Filters',
  data: 'Data in analysis',
  details: 'Details-on-demand',
  stats: 'Statistics',
  explore: 'Explore',
  process: 'Process control',
  whatif: 'What-if scenarios',
  alerts: 'Alerts',
};

export const COMPONENT_LABELS: Record<PageComponent['type'], string> = {
  image: 'Image',
  link: 'Hyperlink',
  button: 'Action button',
  embed: 'Embedded page',
};

export const ACTION_LABELS: Record<DashboardAction['kind'], string> = {
  'go-to-page': 'Open a page',
  'page-step': 'Step to the next or previous page',
  'show-panel': 'Open a side panel',
  'clear-marking': 'Clear the marking',
  'reset-filters': 'Reset all filters',
  'set-parameter': 'Set a parameter value',
};

export function pageComponents(page: Pick<Page, 'components'> | undefined): PageComponent[] {
  if (!page || !Array.isArray(page.components)) return [];
  return page.components.filter((component) => !!component && typeof component.id === 'string');
}

export function parameterMap(parameters: DocumentParameter[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const parameter of parameters) {
    const name = parameter.name.trim();
    if (name) map[name] = parameter.value;
  }
  return map;
}

/** Replace `{{name}}` tokens with the current document parameter values. */
export function substituteParameters(text: string, parameters: DocumentParameter[]): string {
  const values = parameterMap(parameters);
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, raw: string) => {
    const key = raw.trim();
    return key in values ? values[key] : match;
  });
}

export function parameterValue(parameters: DocumentParameter[], name: string): string {
  const key = name.trim().toLowerCase();
  return parameters.find((parameter) => parameter.name.trim().toLowerCase() === key)?.value ?? '';
}

/** Add or update a parameter without renaming or reordering the others. */
export function setParameter(
  parameters: DocumentParameter[],
  name: string,
  value: string
): DocumentParameter[] {
  const key = name.trim();
  if (!key) return parameters;
  const index = parameters.findIndex(
    (parameter) => parameter.name.trim().toLowerCase() === key.toLowerCase()
  );
  if (index < 0) return [...parameters, { name: key, value }];
  if (parameters[index].value === value) return parameters;
  return parameters.map((parameter, at) => (at === index ? { ...parameter, value } : parameter));
}

export function normalizeParameters(input: unknown): DocumentParameter[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: DocumentParameter[] = [];
  for (const entry of input) {
    if (!entry || typeof entry.name !== 'string') continue;
    const name = entry.name.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, value: entry.value === undefined || entry.value === null ? '' : String(entry.value) });
  }
  return out;
}

/** Step through the pages, wrapping around at either end. */
export function stepPage(pages: Page[], activeId: string, delta: number): Page | null {
  if (!pages.length) return null;
  const index = pages.findIndex((page) => page.id === activeId);
  if (index < 0) return delta > 0 ? pages[0] : pages[pages.length - 1] ?? null;
  const next = (index + delta + pages.length) % pages.length;
  return pages[next] ?? null;
}

export function actionSummary(action: DashboardAction | undefined, pages: Page[]): string {
  if (!action) return 'No action configured';
  switch (action.kind) {
    case 'go-to-page': {
      const page = pages.find((candidate) => candidate.id === action.pageId);
      return page ? `Open page “${page.title}”` : 'Open a page that no longer exists';
    }
    case 'page-step':
      return action.delta > 0 ? 'Open the next page' : 'Open the previous page';
    case 'show-panel':
      return `Open the ${PANEL_LABELS[action.panel]} panel`;
    case 'clear-marking':
      return 'Clear the marking';
    case 'reset-filters':
      return 'Reset all filters';
    case 'set-parameter':
      return action.name.trim()
        ? `Set ${action.name.trim()} to “${action.value}”`
        : 'Set a parameter (no name yet)';
    default:
      return 'No action configured';
  }
}

export function componentColumns(component: PageComponent): number {
  const width = component.width ?? 4;
  return Math.min(12, Math.max(2, Math.round(width)));
}

export const DEFAULT_COMPONENT_HEIGHTS: Record<PageComponent['type'], number> = {
  image: 180,
  link: 110,
  button: 84,
  embed: 260,
};

/**
 * Component cards sit in the page grid, whose auto rows collapse for content-sized
 * flex items; an explicit height keeps the card and every following row intact.
 */
export function componentHeight(component: PageComponent): number {
  const height = component.height ?? DEFAULT_COMPONENT_HEIGHTS[component.type];
  return Math.min(600, Math.max(60, Math.round(height)));
}

function isSafeLink(href: string): boolean {
  const value = href.trim().toLowerCase();
  return value.startsWith('http://') || value.startsWith('https://') || value.startsWith('mailto:');
}

function isSafeImage(src: string): boolean {
  const value = src.trim().toLowerCase();
  return (
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('data:image/') ||
    value.startsWith('/')
  );
}

/** Everything wrong with a draft component; an empty list means it can be saved. */
export function validateComponent(component: PageComponent, pages: Page[]): string[] {
  const errors: string[] = [];
  if (!component.title.trim() && component.type !== 'button') {
    errors.push('Give the component a title.');
  }
  if (component.type === 'image') {
    if (!component.src?.trim()) errors.push('Add an image URL or choose a local image.');
    else if (!isSafeImage(component.src)) errors.push('The image must be an http(s), local or data:image URL.');
  }
  if (component.type === 'link') {
    if (!component.href?.trim()) errors.push('Add the hyperlink target.');
    else if (!isSafeLink(component.href)) errors.push('The hyperlink must be an http(s) or mailto: URL.');
  }
  if (component.type === 'embed') {
    const check = checkEmbedUrl(component.href);
    if (check.ok === false) errors.push(check.error);
  }
  if (component.type === 'button') {
    if (!component.title.trim()) errors.push('Give the button a label.');
    const action = component.action;
    if (!action) errors.push('Choose what the button should do.');
    else if (action.kind === 'go-to-page' && !pages.some((page) => page.id === action.pageId)) {
      errors.push('Choose a page for the button to open.');
    } else if (action.kind === 'set-parameter' && !action.name.trim()) {
      errors.push('Name the parameter the button sets.');
    }
  }
  return errors;
}

export function newComponentId(): string {
  return `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

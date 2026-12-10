import type { Column, Page, PageComponent, VizSpec } from './types';

/**
 * Local page template library.
 *
 * A template stores page definitions only: title, text, visualization specs and
 * dashboard components. Data rows, filters and credentials are never stored.
 * Templates live in this browser's localStorage and can be applied to any table
 * whose column names match.
 */

export type PageTemplate = {
  id: string;
  name: string;
  createdAt: string;
  page: {
    title: string;
    text: string;
    vizzes: VizSpec[];
    components?: PageComponent[];
  };
};

export const PAGE_TEMPLATE_KEY = 'asteron.page-templates';
export const MAX_TEMPLATES = 30;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storageOrNull(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function cleanPage(page: unknown): PageTemplate['page'] | null {
  if (!isObject(page)) return null;
  const vizzes = Array.isArray(page.vizzes)
    ? page.vizzes
        .filter(isObject)
        .filter((viz) => typeof viz.id === 'string' && typeof viz.type === 'string' && typeof viz.title === 'string')
        .slice(0, 60) as unknown as VizSpec[]
    : [];
  const components = Array.isArray(page.components)
    ? page.components
        .filter(isObject)
        .filter((component) => typeof component.id === 'string' && typeof component.type === 'string' && typeof component.title === 'string')
        .slice(0, 40) as unknown as PageComponent[]
    : [];
  const text = typeof page.text === 'string' ? page.text.slice(0, 20_000) : '';
  const title = typeof page.title === 'string' ? page.title.slice(0, 120) : 'Template page';
  if (!vizzes.length && !components.length && !text.trim()) return null;
  return { title, text, vizzes, components: components.length ? components : undefined };
}

export function parsePageTemplates(raw: string | null): PageTemplate[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter(isObject)
    .map((entry): PageTemplate | null => {
      const page = cleanPage(entry.page);
      if (
        !page ||
        typeof entry.id !== 'string' ||
        !entry.id ||
        typeof entry.name !== 'string' ||
        !entry.name ||
        typeof entry.createdAt !== 'string'
      ) {
        return null;
      }
      return { id: entry.id, name: entry.name.slice(0, 80), createdAt: entry.createdAt, page };
    })
    .filter((entry): entry is PageTemplate => Boolean(entry))
    .slice(0, MAX_TEMPLATES);
}

export function loadPageTemplates(storage?: StorageLike | null): PageTemplate[] {
  const target = storageOrNull(storage);
  if (!target) return [];
  try {
    return parsePageTemplates(target.getItem(PAGE_TEMPLATE_KEY));
  } catch {
    return [];
  }
}

export function savePageTemplates(templates: PageTemplate[], storage?: StorageLike | null): boolean {
  const target = storageOrNull(storage);
  if (!target) return false;
  try {
    target.setItem(PAGE_TEMPLATE_KEY, JSON.stringify(templates.slice(0, MAX_TEMPLATES)));
    return true;
  } catch {
    return false;
  }
}

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function makePageTemplate(name: string, page: Page, now = new Date()): PageTemplate {
  const clean = name.trim();
  if (!clean) throw new Error('Give the template a name.');
  const content = cleanPage(page);
  if (!content) throw new Error('This page has no text, visualization or component to save.');
  return {
    id: uid('template'),
    name: clean.slice(0, 80),
    createdAt: now.toISOString(),
    page: JSON.parse(JSON.stringify(content)) as PageTemplate['page'],
  };
}

export function upsertPageTemplate(templates: PageTemplate[], template: PageTemplate): PageTemplate[] {
  return [template, ...templates.filter((entry) => entry.id !== template.id)].slice(0, MAX_TEMPLATES);
}

export function removePageTemplate(templates: PageTemplate[], id: string): PageTemplate[] {
  return templates.filter((entry) => entry.id !== id);
}

const vizColumnKeys = ['x', 'y', 'start', 'end', 'colorBy', 'sizeBy', 'panelBy'] as const;

export function templateColumns(template: PageTemplate): string[] {
  const names = new Set<string>();
  for (const viz of template.page.vizzes) {
    for (const key of vizColumnKeys) {
      const value = viz[key];
      if (typeof value === 'string' && value) names.add(value);
    }
  }
  return [...names];
}

export type TemplateFit = {
  available: string[];
  missing: string[];
  usableVizzes: number;
  skippedVizzes: number;
  usable: boolean;
};

/** Which template columns exist in the current table, and how many visuals fit. */
export function templateFit(template: PageTemplate, columns: Column[]): TemplateFit {
  const present = new Set(columns.map((column) => column.name));
  const referenced = templateColumns(template);
  const available = referenced.filter((name) => present.has(name));
  const missing = referenced.filter((name) => !present.has(name));
  const usableVizzes = template.page.vizzes.filter((viz) =>
    vizColumnKeys.every((key) => {
      const value = viz[key];
      return typeof value !== 'string' || !value || present.has(value);
    })
  ).length;
  const skippedVizzes = template.page.vizzes.length - usableVizzes;
  return {
    available,
    missing,
    usableVizzes,
    skippedVizzes,
    usable: usableVizzes > 0 || Boolean(template.page.components?.length) || Boolean(template.page.text.trim()),
  };
}

/**
 * Clone a template into a new page. Visuals that reference missing columns are
 * skipped so a template never creates broken charts. New ids avoid collisions.
 */
export function applyPageTemplate(
  template: PageTemplate,
  columns: Column[],
  makeId: (prefix: string) => string = uid
): { page: Page; skipped: number } {
  const present = new Set(columns.map((column) => column.name));
  const vizzes = template.page.vizzes
    .filter((viz) =>
      vizColumnKeys.every((key) => {
        const value = viz[key];
        return typeof value !== 'string' || !value || present.has(value);
      })
    )
    .map((viz) => ({ ...viz, id: makeId('viz') }));
  const components = template.page.components?.map((component) => ({ ...component, id: makeId('component') }));
  const page: Page = {
    id: makeId('page'),
    title: template.name,
    text: template.page.text,
    vizzes,
    ...(components?.length ? { components } : {}),
  };
  return { page, skipped: template.page.vizzes.length - vizzes.length };
}

import { describe, expect, it } from 'vitest';
import type { Column, Page } from '../src/lib/types';
import {
  PAGE_TEMPLATE_KEY,
  applyPageTemplate,
  loadPageTemplates,
  makePageTemplate,
  parsePageTemplates,
  removePageTemplate,
  savePageTemplates,
  templateFit,
  upsertPageTemplate,
} from '../src/lib/pageTemplates';

const columns: Column[] = [
  { name: 'Region', type: 'string' },
  { name: 'Sales', type: 'number' },
  { name: 'Profit', type: 'number' },
];

const page: Page = {
  id: 'page-1',
  title: 'Overview',
  text: 'Sales by region',
  vizzes: [
    { id: 'viz-1', type: 'bar', title: 'Sales by region', x: 'Region', y: 'Sales' },
    { id: 'viz-2', type: 'line', title: 'Profit', x: 'Region', y: 'Profit' },
  ],
};

function memoryStorage(initial = '') {
  let value = initial;
  return {
    getItem: (key: string) => (key === PAGE_TEMPLATE_KEY ? value : null),
    setItem: (key: string, next: string) => {
      value = next;
    },
    read: () => value,
  };
}

describe('page templates', () => {
  it('rejects empty names and empty pages', () => {
    expect(() => makePageTemplate('  ', page)).toThrow(/name/i);
    expect(() => makePageTemplate('Blank', { ...page, text: '', vizzes: [] })).toThrow(/no text/i);
  });

  it('saves definitions without row data and round-trips through storage', () => {
    const template = makePageTemplate('  Sales overview  ', page, new Date('2026-12-10T00:00:00Z'));
    expect(template.name).toBe('Sales overview');
    expect(template.createdAt).toBe('2026-12-10T00:00:00.000Z');
    expect(JSON.stringify(template)).not.toContain('orderId');
    const storage = memoryStorage();
    expect(savePageTemplates([template], storage)).toBe(true);
    expect(loadPageTemplates(storage)).toEqual([template]);
    expect(storage.read()).toContain('Sales by region');
  });

  it('ignores malformed entries and caps the library', () => {
    expect(parsePageTemplates('not json')).toEqual([]);
    expect(parsePageTemplates(JSON.stringify([{ id: 'x' }, { id: 'a', name: 'A', createdAt: 'now', page: { text: '' } }]))).toEqual([]);
    const good = makePageTemplate('Good', page);
    const many = Array.from({ length: 40 }, (_, index) => ({ ...good, id: `t-${index}`, name: `T${index}` }));
    expect(parsePageTemplates(JSON.stringify(many))).toHaveLength(30);
  });

  it('reports missing columns and usable visuals', () => {
    const template = makePageTemplate('Sales', page);
    expect(templateFit(template, columns)).toMatchObject({ missing: [], usableVizzes: 2, skippedVizzes: 0, usable: true });
    const fit = templateFit(template, [
      { name: 'Region', type: 'string' },
      { name: 'Sales', type: 'number' },
    ]);
    expect(fit.missing).toEqual(['Profit']);
    expect(fit.usableVizzes).toBe(1);
    expect(fit.skippedVizzes).toBe(1);
  });

  it('clones a page with new ids and skips visuals whose columns are absent', () => {
    const template = makePageTemplate('Reusable sales', page);
    let counter = 0;
    const result = applyPageTemplate(template, columns, (prefix) => `${prefix}-new-${counter++}`);
    expect(result.skipped).toBe(0);
    expect(result.page.id).toBe('page-new-2');
    expect(result.page.title).toBe('Reusable sales');
    expect(result.page.text).toBe('Sales by region');
    expect(result.page.vizzes.map((viz) => viz.id)).toEqual(['viz-new-0', 'viz-new-1']);
    const partial = applyPageTemplate(template, [{ name: 'Region', type: 'string' }], (prefix) => `${prefix}-x`);
    expect(partial.skipped).toBe(2);
    expect(partial.page.vizzes).toEqual([]);
  });

  it('copies components and supports remove/upsert', () => {
    const withComponent: Page = {
      ...page,
      vizzes: [],
      components: [{ id: 'c-1', type: 'button', title: 'Go', action: { kind: 'page-step', delta: 1 } }],
    };
    const template = makePageTemplate('Navigation', withComponent);
    const result = applyPageTemplate(template, columns, (prefix) => `${prefix}-copy`);
    expect(result.page.components?.[0]).toMatchObject({ id: 'component-copy', type: 'button', title: 'Go' });
    const list = upsertPageTemplate([], template);
    expect(list).toHaveLength(1);
    expect(removePageTemplate(list, template.id)).toEqual([]);
  });
});

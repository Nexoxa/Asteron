import { describe, expect, it } from 'vitest';
import {
  actionSummary,
  componentColumns,
  componentHeight,
  normalizeParameters,
  pageComponents,
  parameterValue,
  setParameter,
  stepPage,
  substituteParameters,
  validateComponent,
} from '../src/lib/dashboard';
import type { Page, PageComponent } from '../src/lib/types';

const pages: Page[] = [
  { id: 'p1', title: 'Overview', text: '', vizzes: [] },
  { id: 'p2', title: 'Regions', text: '', vizzes: [] },
  { id: 'p3', title: 'Products', text: '', vizzes: [] },
];

const button = (patch: Partial<PageComponent> = {}): PageComponent => ({
  id: 'comp-1',
  type: 'button',
  title: 'Next page',
  action: { kind: 'page-step', delta: 1 },
  ...patch,
});

describe('dashboard parameters', () => {
  it('substitutes known tokens and leaves unknown ones visible', () => {
    const parameters = [
      { name: 'Region', value: 'West' },
      { name: 'Year', value: '2026' },
    ];
    expect(substituteParameters('Sales in {{Region}} for {{ Year }}', parameters)).toBe(
      'Sales in West for 2026'
    );
    expect(substituteParameters('Sales in {{Region}} and {{Missing}}', parameters)).toBe(
      'Sales in West and {{Missing}}'
    );
    expect(substituteParameters('No tokens here', [])).toBe('No tokens here');
  });

  it('appends new parameters, updates case-insensitively and keeps order', () => {
    const start = [{ name: 'Region', value: 'East' }];
    const added = setParameter(start, 'Year', '2026');
    expect(added).toEqual([
      { name: 'Region', value: 'East' },
      { name: 'Year', value: '2026' },
    ]);

    const updated = setParameter(added, 'region', 'West');
    expect(updated.map((parameter) => parameter.name)).toEqual(['Region', 'Year']);
    expect(updated[0].value).toBe('West');

    expect(setParameter(updated, 'Region', 'West')).toBe(updated);
    expect(setParameter(start, '   ', 'ignored')).toBe(start);
  });

  it('reads, normalizes and de-duplicates parameter values', () => {
    expect(parameterValue([{ name: 'Region', value: 'West' }], ' region ')).toBe('West');
    expect(parameterValue([], 'Region')).toBe('');

    expect(
      normalizeParameters([
        { name: ' Region ', value: 'West' },
        { name: 'region', value: 'East' },
        { name: '', value: 'dropped' },
        { value: 'no name' },
        { name: 'Year', value: 2026 },
      ])
    ).toEqual([
      { name: 'Region', value: 'West' },
      { name: 'Year', value: '2026' },
    ]);
    expect(normalizeParameters(undefined)).toEqual([]);
  });
});

describe('dashboard page stepping', () => {
  it('steps forward and wraps from the last page to the first', () => {
    expect(stepPage(pages, 'p1', 1)?.id).toBe('p2');
    expect(stepPage(pages, 'p3', 1)?.id).toBe('p1');
  });

  it('steps backward and wraps from the first page to the last', () => {
    expect(stepPage(pages, 'p2', -1)?.id).toBe('p1');
    expect(stepPage(pages, 'p1', -1)?.id).toBe('p3');
  });

  it('starts at an end when the active page is unknown, and stops without pages', () => {
    expect(stepPage(pages, 'missing', 1)?.id).toBe('p1');
    expect(stepPage(pages, 'missing', -1)?.id).toBe('p3');
    expect(stepPage([], 'p1', 1)).toBeNull();
  });
});

describe('dashboard actions', () => {
  it('summarizes every action for the authoring UI', () => {
    expect(actionSummary({ kind: 'go-to-page', pageId: 'p2' }, pages)).toBe('Open page “Regions”');
    expect(actionSummary({ kind: 'go-to-page', pageId: 'gone' }, pages)).toContain('no longer exists');
    expect(actionSummary({ kind: 'page-step', delta: 1 }, pages)).toBe('Open the next page');
    expect(actionSummary({ kind: 'page-step', delta: -1 }, pages)).toBe('Open the previous page');
    expect(actionSummary({ kind: 'show-panel', panel: 'details' }, pages)).toBe(
      'Open the Details-on-demand panel'
    );
    expect(actionSummary({ kind: 'clear-marking' }, pages)).toBe('Clear the marking');
    expect(actionSummary({ kind: 'reset-filters' }, pages)).toBe('Reset all filters');
    expect(actionSummary({ kind: 'set-parameter', name: 'Region', value: 'West' }, pages)).toBe(
      'Set Region to “West”'
    );
    expect(actionSummary(undefined, pages)).toBe('No action configured');
  });

  it('accepts a valid button and rejects missing labels, pages and parameter names', () => {
    expect(validateComponent(button(), pages)).toEqual([]);

    expect(validateComponent(button({ title: '' }), pages)).toEqual(['Give the button a label.']);
    expect(
      validateComponent(button({ action: { kind: 'go-to-page', pageId: 'gone' } }), pages)
    ).toEqual(['Choose a page for the button to open.']);
    expect(
      validateComponent(button({ action: { kind: 'set-parameter', name: ' ', value: '1' } }), pages)
    ).toEqual(['Name the parameter the button sets.']);
    expect(validateComponent(button({ action: undefined }), pages)).toEqual([
      'Choose what the button should do.',
    ]);
  });

  it('requires safe image and hyperlink targets', () => {
    expect(validateComponent({ id: 'i', type: 'image', title: 'Logo', src: '' }, pages)).toEqual([
      'Add an image URL or choose a local image.',
    ]);
    expect(
      validateComponent({ id: 'i', type: 'image', title: 'Logo', src: 'javascript:alert(1)' }, pages)
    ).toEqual(['The image must be an http(s), local or data:image URL.']);
    expect(
      validateComponent({ id: 'i', type: 'image', title: 'Logo', src: 'data:image/png;base64,AA' }, pages)
    ).toEqual([]);

    expect(validateComponent({ id: 'l', type: 'link', title: 'Docs', href: '' }, pages)).toEqual([
      'Add the hyperlink target.',
    ]);
    expect(
      validateComponent({ id: 'l', type: 'link', title: 'Docs', href: 'javascript:alert(1)' }, pages)
    ).toEqual(['The hyperlink must be an http(s) or mailto: URL.']);
    expect(
      validateComponent({ id: 'l', type: 'link', title: 'Docs', href: 'https://example.com' }, pages)
    ).toEqual([]);
  });
});

describe('dashboard components', () => {
  it('reads components defensively and clamps card widths', () => {
    expect(pageComponents(undefined)).toEqual([]);
    expect(
      pageComponents({ components: [{ id: 'a', type: 'button', title: 'Go' }, { title: 'no id' } as any] })
    ).toEqual([{ id: 'a', type: 'button', title: 'Go' }]);

    expect(componentColumns({ id: 'a', type: 'button', title: 'Go', width: 99 })).toBe(12);
    expect(componentColumns({ id: 'a', type: 'button', title: 'Go', width: 1 })).toBe(2);
    expect(componentColumns({ id: 'a', type: 'button', title: 'Go' })).toBe(4);
  });

  it('gives every component type an explicit, clamped card height', () => {
    expect(componentHeight({ id: 'a', type: 'button', title: 'Go' })).toBe(84);
    expect(componentHeight({ id: 'a', type: 'image', title: 'Logo' })).toBe(180);
    expect(componentHeight({ id: 'a', type: 'link', title: 'Docs' })).toBe(110);
    expect(componentHeight({ id: 'a', type: 'button', title: 'Go', height: 999 })).toBe(600);
    expect(componentHeight({ id: 'a', type: 'button', title: 'Go', height: 10 })).toBe(60);
    expect(componentHeight({ id: 'a', type: 'image', title: 'Logo', height: 212.4 })).toBe(212);
  });
});

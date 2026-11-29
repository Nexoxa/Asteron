import { describe, expect, it } from 'vitest';
import {
  applyDrill,
  drillLabel,
  drillState,
  drilledValue,
  formatDrillPath,
  parseDrillPath,
  pushDrill,
} from '../src/lib/drill';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { __id: 0, Category: 'Technology', Sub: 'Laptops', Product: 'Aero' },
  { __id: 1, Category: 'Technology', Sub: 'Laptops', Product: 'Vertex' },
  { __id: 2, Category: 'Technology', Sub: 'Phones', Product: 'Lumen' },
  { __id: 3, Category: 'Furniture', Sub: 'Chairs', Product: 'Nimbus' },
];

const path = ['Category', 'Sub', 'Product'];

describe('drill hierarchy', () => {
  it('parses a drill order and ignores unknown or repeated columns', () => {
    expect(parseDrillPath('Category > Sub > Product')).toEqual(path);
    expect(parseDrillPath('Category, Sub')).toEqual(['Category', 'Sub']);
    expect(parseDrillPath('  Category  > > Sub ')).toEqual(['Category', 'Sub']);
    expect(parseDrillPath('Category > Missing > Category', ['Category', 'Sub'])).toEqual(['Category']);
    expect(parseDrillPath('')).toEqual([]);
    expect(formatDrillPath(path)).toBe('Category > Sub > Product');
  });

  it('resolves the active, next and effective X columns at each depth', () => {
    const root = drillState(path, [], 'Ignored');
    expect(root).toMatchObject({ activeColumn: 'Category', nextColumn: 'Sub', x: 'Ignored', canDrill: true, depth: 0 });

    const first = drillState(path, [{ column: 'Category', value: 'Technology' }], 'Ignored');
    expect(first).toMatchObject({ activeColumn: 'Sub', nextColumn: 'Product', x: 'Sub', canDrill: true, depth: 1 });

    const last = drillState(path, [
      { column: 'Category', value: 'Technology' },
      { column: 'Sub', value: 'Laptops' },
    ]);
    expect(last).toMatchObject({ activeColumn: 'Product', nextColumn: undefined, x: 'Product', canDrill: false, depth: 2 });
  });

  it('filters rows to every drilled level', () => {
    expect(applyDrill(rows, [])).toHaveLength(4);
    const tech = applyDrill(rows, [{ column: 'Category', value: 'Technology' }]);
    expect(tech.map((row) => row.__id)).toEqual([0, 1, 2]);
    const laptops = applyDrill(rows, [
      { column: 'Category', value: 'Technology' },
      { column: 'Sub', value: 'Laptops' },
    ]);
    expect(laptops.map((row) => row.__id)).toEqual([0, 1]);
    expect(applyDrill(rows, [{ column: 'Category', value: 'Missing' }])).toEqual([]);
    expect(applyDrill([{ __id: 9, Category: null }], [{ column: 'Category', value: '(empty)' }])).toHaveLength(1);
  });

  it('derives the drill value from clicked rows only when it is unambiguous', () => {
    expect(drilledValue(rows, [0, 1, 2], 'Category')).toBe('Technology');
    expect(drilledValue(rows, [0, 3], 'Category')).toBeNull();
    expect(drilledValue(rows, [0, 1], 'Sub')).toBe('Laptops');
    expect(drilledValue(rows, [], 'Category')).toBeNull();
    expect(drilledValue(rows, [99], 'Category')).toBeNull();
  });

  it('caps the drill stack at the hierarchy depth and labels crumbs', () => {
    const one = pushDrill([], { column: 'Category', value: 'Technology' }, path);
    expect(one).toHaveLength(1);
    const two = pushDrill(one, { column: 'Sub', value: 'Laptops' }, path);
    expect(two).toHaveLength(2);
    expect(pushDrill(two, { column: 'Product', value: 'Aero' }, path)).toBe(two);
    expect(drillLabel(two[1])).toBe('Sub: Laptops');
  });
});

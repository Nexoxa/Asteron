import { describe, expect, it } from 'vitest';
import { compareSelection, rowsInScope } from '../src/lib/selection';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'Region', type: 'string' },
  { name: 'Sales', type: 'number' },
  { name: 'Profit', type: 'number' },
];

const rows: Row[] = [
  { __id: 0, Region: 'East', Sales: 100, Profit: 10 },
  { __id: 1, Region: 'West', Sales: 200, Profit: 20 },
  { __id: 2, Region: 'East', Sales: 300, Profit: null },
  { __id: 3, Region: 'North', Sales: null, Profit: 40 },
];

describe('selecting marked rows', () => {
  it('splits rows into all, marked and unmarked without changing order', () => {
    const marked = new Set([1, 3]);
    expect(rowsInScope(rows, marked, 'all')).toEqual(rows);
    expect(rowsInScope(rows, marked, 'marked').map((row) => row.__id)).toEqual([1, 3]);
    expect(rowsInScope(rows, marked, 'unmarked').map((row) => row.__id)).toEqual([0, 2]);
    expect(rowsInScope(rows, new Set(), 'marked')).toEqual([]);
  });

  it('compares marked and unmarked numeric means, skipping missing values', () => {
    const marked = new Set([0, 2]);
    const comparison = compareSelection(rows, marked, columns);
    expect(comparison.map((measure) => measure.name)).toEqual(['Sales', 'Profit']);
    expect(comparison[0].marked).toEqual({ count: 2, sum: 400, mean: 200 });
    expect(comparison[0].unmarked).toEqual({ count: 1, sum: 200, mean: 200 });
    expect(comparison[1].marked).toEqual({ count: 1, sum: 10, mean: 10 });
    expect(comparison[1].unmarked).toEqual({ count: 2, sum: 60, mean: 30 });
  });

  it('reports an empty selection with no means', () => {
    const comparison = compareSelection(rows, new Set(), columns);
    expect(comparison[0].marked).toEqual({ count: 0, sum: 0, mean: NaN });
    expect(comparison[0].unmarked.count).toBe(3);
    expect(comparison[0].unmarked.mean).toBe(200);
  });
});

import { describe, expect, it } from 'vitest';
import { aggValue, histogram, pivot } from '../src/lib/agg';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { v: 1, g: 'a', c: 'x' },
  { v: 2, g: 'a', c: 'y' },
  { v: 3, g: 'b', c: 'x' },
];

describe('aggregation', () => {
  it('supports the shared aggregation functions', () => {
    expect(aggValue(rows, 'v', 'sum')).toBe(6);
    expect(aggValue(rows, 'v', 'avg')).toBe(2);
    expect(aggValue(rows, 'v', 'min')).toBe(1);
    expect(aggValue(rows, 'v', 'max')).toBe(3);
    expect(aggValue(rows, 'v', 'median')).toBe(2);
    expect(aggValue(rows, 'v', 'count')).toBe(3);
    expect(aggValue(rows, 'g', 'distinct')).toBe(2);
  });

  it('builds a pivot with row, column and grand totals', () => {
    const table = pivot(rows, 'g', 'c', 'v', 'sum');
    expect(table.rowKeys).toEqual(['a', 'b']);
    expect(table.colKeys).toEqual(['x', 'y']);
    expect(table.cells.a.x).toBe(1);
    expect(table.cells.a.y).toBe(2);
    expect(table.cells.b.x).toBe(3);
    expect(table.cells.b.y).toBe(0);
    expect(table.rowTotals).toEqual({ a: 3, b: 3 });
    expect(table.grand).toBe(6);
  });

  it('supports a single all-rows pivot', () => {
    const table = pivot(rows, undefined, undefined, 'v', 'sum');
    expect(table.rowKeys).toEqual(['All']);
    expect(table.rowTotals.All).toBe(6);
  });

  it('bins numeric values without losing observations', () => {
    const bins = histogram([0, 1, 2, 3, 4, 5], 3);
    expect(bins).toHaveLength(3);
    expect(bins.reduce((sum, bin) => sum + bin.value, 0)).toBe(6);
    expect(histogram([], 4)).toEqual([]);
  });
});

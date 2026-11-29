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

  it('computes sample standard deviation and variance', () => {
    expect(aggValue(rows, 'v', 'stdev')).toBeCloseTo(1, 12);
    expect(aggValue(rows, 'v', 'var')).toBeCloseTo(1, 12);
    const spread: Row[] = [{ v: 2 }, { v: 4 }, { v: 4 }, { v: 4 }, { v: 5 }, { v: 5 }, { v: 7 }, { v: 9 }];
    expect(aggValue(spread, 'v', 'var')).toBeCloseTo(4.5714286, 6);
    expect(aggValue(spread, 'v', 'stdev')).toBeCloseTo(2.13809, 4);
    expect(aggValue([{ v: 7 }], 'v', 'stdev')).toBe(0);
    expect(aggValue([], 'v', 'stdev')).toBe(0);
  });

  it('counts distinct values rather than rows', () => {
    const repeated: Row[] = [{ g: 'a' }, { g: 'a' }, { g: 'b' }, { g: '' }];
    expect(aggValue(repeated, 'g', 'distinct')).toBe(3);
    expect(aggValue(repeated, 'g', 'count')).toBe(4);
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

  it('carries the new aggregates through pivot groups', () => {
    const table = pivot(rows, 'g', undefined, 'v', 'stdev');
    expect(table.rowTotals.a).toBeCloseTo(0.7071068, 6);
    expect(table.rowTotals.b).toBe(0);
    expect(table.rowTotals.a).toBeCloseTo(Math.sqrt(0.5), 6);
    expect(pivot(rows, 'g', undefined, 'v', 'var').rowTotals.a).toBeCloseTo(0.5, 12);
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

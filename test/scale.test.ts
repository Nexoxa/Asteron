import { describe, expect, it } from 'vitest';
import { safeMax, safeMin } from '../src/lib/scale';

describe('scale helpers', () => {
  it('finds max and min without spreading huge sequences into arguments', () => {
    const values = new Array(500_000).fill(0).map((_, index) => index % 997);
    expect(safeMax(values)).toBe(996);
    expect(safeMin(values, 10_000)).toBe(0);
    expect(safeMax([])).toBe(0);
    expect(safeMin([], 5)).toBe(5);
    expect(safeMax([Number.NaN, 4, Infinity, -3])).toBe(4);
    expect(safeMin([Number.NaN, 4, -3], 0)).toBe(-3);
  });
});

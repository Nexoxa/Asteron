import { describe, expect, it } from 'vitest';
import { bandExtent, inDomain, orderedBand } from '../src/lib/annotations';

describe('reference annotations', () => {
  it('orders a band entered high-to-low', () => {
    expect(orderedBand(5, 2)).toEqual([2, 5]);
    expect(orderedBand(2, 5)).toEqual([2, 5]);
  });

  it('clips a band to the visible domain', () => {
    expect(bandExtent(2, 8, [0, 5])).toEqual([2, 5]);
    expect(bandExtent(-4, 1, [0, 5])).toEqual([0, 1]);
    expect(bandExtent(1, 4, [0, 5])).toEqual([1, 4]);
  });

  it('drops a band that misses the domain', () => {
    expect(bandExtent(9, 12, [0, 5])).toBeNull();
    expect(bandExtent(-8, -1, [0, 5])).toBeNull();
  });

  it('keeps markers on the domain edges', () => {
    expect(inDomain(0, [0, 5])).toBe(true);
    expect(inDomain(5, [0, 5])).toBe(true);
    expect(inDomain(5.01, [0, 5])).toBe(false);
    expect(inDomain(Number.NaN, [0, 5])).toBe(false);
  });
});

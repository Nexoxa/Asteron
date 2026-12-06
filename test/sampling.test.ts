import { describe, expect, it } from 'vitest';
import { bootstrapMeans, meanConfidenceInterval, requiredSampleSize } from '../src/lib/sampling';
import { tCritical } from '../src/lib/tests';

describe('mean confidence interval', () => {
  const values = [1, 2, 3, 4, 5];

  it('matches the hand-computed t interval', () => {
    const result = meanConfidenceInterval(values, 0.95);
    expect(result.mean).toBe(3);
    expect(result.n).toBe(5);
    expect(result.sd).toBeCloseTo(1.5811, 4);
    expect(result.se).toBeCloseTo(0.7071, 4);
    expect(result.critical).toBeCloseTo(2.7764, 3);
    expect(result.margin).toBeCloseTo(1.9632, 3);
    expect(result.low).toBeCloseTo(1.0368, 3);
    expect(result.high).toBeCloseTo(4.9632, 3);
  });

  it('widens with a higher confidence level', () => {
    const ninety = meanConfidenceInterval(values, 0.9);
    const ninetyNine = meanConfidenceInterval(values, 0.99);
    expect(ninety.margin).toBeLessThan(ninetyNine.margin);
    expect(ninetyNine.critical).toBeCloseTo(4.6041, 3);
    expect(ninetyNine.low).toBeCloseTo(-0.2556, 3);
  });

  it('reports a zero-width interval for a constant sample', () => {
    const result = meanConfidenceInterval([5, 5, 5], 0.95);
    expect(result.sd).toBe(0);
    expect(result.margin).toBe(0);
    expect(result.low).toBe(5);
    expect(result.high).toBe(5);
  });

  it('refuses too few values and an invalid level', () => {
    expect(() => meanConfidenceInterval([1], 0.95)).toThrow(/at least two/);
    expect(() => meanConfidenceInterval([1, 2], 1.2)).toThrow(/between 0 and 1/);
  });
});

describe('sample size planning', () => {
  it('finds a size whose t half-width meets the target margin', () => {
    const size = requiredSampleSize(10, 1, 0.95);
    expect(size).toBeGreaterThan(380);
    expect(size).toBeLessThan(400);
    const halfWidth = (tCritical(size - 1, 0.975) * 10) / Math.sqrt(size);
    expect(halfWidth).toBeLessThanOrEqual(1);
  });

  it('asks for more rows for a tighter margin or a higher level', () => {
    expect(requiredSampleSize(10, 0.5, 0.95)).toBeGreaterThan(requiredSampleSize(10, 1, 0.95));
    expect(requiredSampleSize(10, 1, 0.99)).toBeGreaterThan(requiredSampleSize(10, 1, 0.95));
  });

  it('refuses degenerate inputs', () => {
    expect(() => requiredSampleSize(0, 1)).toThrow(/positive standard deviation/);
    expect(() => requiredSampleSize(10, 0)).toThrow(/greater than zero/);
  });
});

describe('bootstrap of the mean', () => {
  it('is deterministic for a seed and brackets the sample mean', () => {
    const first = bootstrapMeans([1, 2, 3, 4, 5], { resamples: 200, seed: 7 });
    const second = bootstrapMeans([1, 2, 3, 4, 5], { resamples: 200, seed: 7 });
    expect(first.means).toHaveLength(200);
    expect(first.means).toEqual(second.means);
    expect(first.low).toBeLessThan(3);
    expect(first.high).toBeGreaterThan(3);
    expect(first.seed).toBe(7);
    expect(first.resamples).toBe(200);
  });

  it('changes the resampling when the seed changes', () => {
    const first = bootstrapMeans([1, 2, 3, 4, 5], { resamples: 100, seed: 1 });
    const second = bootstrapMeans([1, 2, 3, 4, 5], { resamples: 100, seed: 2 });
    expect(first.means).not.toEqual(second.means);
  });

  it('nests the intervals as the level rises', () => {
    const ninety = bootstrapMeans([1, 2, 3, 4, 5, 9], { resamples: 500, seed: 3, level: 0.9 });
    const ninetyFive = bootstrapMeans([1, 2, 3, 4, 5, 9], { resamples: 500, seed: 3, level: 0.95 });
    const ninetyNine = bootstrapMeans([1, 2, 3, 4, 5, 9], { resamples: 500, seed: 3, level: 0.99 });
    expect(ninety.low).toBeGreaterThanOrEqual(ninetyFive.low);
    expect(ninety.high).toBeLessThanOrEqual(ninetyFive.high);
    expect(ninetyFive.low).toBeGreaterThanOrEqual(ninetyNine.low);
    expect(ninetyFive.high).toBeLessThanOrEqual(ninetyNine.high);
  });

  it('keeps a constant sample constant', () => {
    const result = bootstrapMeans([4, 4, 4], { resamples: 50, seed: 1 });
    expect(new Set(result.means)).toEqual(new Set([4]));
    expect(result.low).toBe(4);
    expect(result.high).toBe(4);
  });

  it('refuses too few values', () => {
    expect(() => bootstrapMeans([1], { resamples: 10 })).toThrow(/at least two/);
  });
});

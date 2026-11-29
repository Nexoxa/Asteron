import { describe, expect, it } from 'vitest';
import {
  correlationMatrix,
  cumulativeFrequency,
  dependencyStrength,
  describe as describeValues,
  frequency,
  kurtosis,
  mean,
  median,
  missingCount,
  modes,
  numericValues,
  pearson,
  percentile,
  skewness,
  similarity,
  similarityMatrix,
  spearman,
  stdDev,
  stdError,
  strongestPairs,
  variance,
} from '../src/lib/stats';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { x: 1, y: 2, label: 'a' },
  { x: 2, y: 4, label: 'b' },
  { x: 3, y: 6, label: 'c' },
  { x: 4, y: 9, label: 'd' },
  { x: null, y: 5, label: 'e' },
  { x: 5, y: '', label: 'f' },
];

describe('descriptive statistics', () => {
  it('collects finite numeric values and counts missing cells', () => {
    expect(numericValues(rows, 'x')).toEqual([1, 2, 3, 4, 5]);
    expect(missingCount(rows, 'x')).toBe(1);
    expect(missingCount(rows, 'y')).toBe(1);
    expect(numericValues([], 'x')).toEqual([]);
  });

  it('computes central tendency', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([5, 1, 3])).toBe(3);
    expect(mean([])).toBe(0);
    expect(median([])).toBe(0);
  });

  it('interpolates percentiles and reports ties as modes', () => {
    expect(percentile([1, 2, 3, 4], 25)).toBe(1.75);
    expect(percentile([1, 2, 3, 4], 75)).toBe(3.25);
    expect(percentile([1, 2, 3, 4], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4], 100)).toBe(4);
    expect(modes([1, 2, 2, 3, 3, 4])).toEqual([2, 3]);
    expect(modes([1, 2, 3])).toEqual([]);
  });

  it('uses sample variance and its derived measures', () => {
    const values = [1, 2, 3, 4];
    expect(variance(values)).toBeCloseTo(1.6666667, 6);
    expect(variance(values, false)).toBeCloseTo(1.25, 6);
    expect(stdDev(values)).toBeCloseTo(1.2909944, 6);
    expect(stdError(values)).toBeCloseTo(0.6454972, 6);
    expect(stdDev([7])).toBe(0);
  });

  it('computes moment skewness and excess kurtosis', () => {
    const symmetric = [1, 2, 3, 4, 5];
    expect(skewness(symmetric)).toBeCloseTo(0, 12);
    const skewed = [1, 1, 1, 2, 10];
    expect(skewness(skewed)).toBeGreaterThan(0);
    // A normal sample's excess kurtosis sits near zero; a peaked one is positive.
    expect(kurtosis(symmetric)).toBeLessThan(0);
    expect(kurtosis([0, 0, 0, 0, 0, 0, 10])).toBeGreaterThan(0);
    expect(kurtosis([1, 1, 1])).toBe(0);
  });

  it('summarizes a sample end to end', () => {
    const summary = describeValues([1, 2, 3, 4], 2);
    expect(summary.count).toBe(4);
    expect(summary.missing).toBe(2);
    expect(summary.sum).toBe(10);
    expect(summary.min).toBe(1);
    expect(summary.max).toBe(4);
    expect(summary.range).toBe(3);
    expect(summary.mean).toBe(2.5);
    expect(summary.q1).toBe(1.75);
    expect(summary.q3).toBe(3.25);
    expect(summary.iqr).toBe(1.5);
    expect(summary.variance).toBeCloseTo(1.6666667, 6);
    expect(describeValues([]).count).toBe(0);
    expect(describeValues([]).mean).toBe(0);
  });

  it('bins values and builds a cumulative distribution', () => {
    const bins = frequency([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect(bins).toHaveLength(5);
    expect(bins.reduce((total, bin) => total + bin.count, 0)).toBe(10);
    const cumulative = cumulativeFrequency(bins);
    expect(cumulative[cumulative.length - 1].cumulative).toBe(10);
    expect(cumulative[cumulative.length - 1].cumulativePct).toBeCloseTo(100, 9);
    expect(frequency([], 5)).toEqual([]);
  });
});

describe('correlation analysis', () => {
  it('measures Pearson correlation over pairwise-complete rows', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(pearson([1, 2, 3], [6, 4, 2])).toBeCloseTo(-1, 12);
    expect(pearson([1, 2, 3], [2, 4, 7])).toBeCloseTo(0.9933993, 6);
    expect(pearson([1, 2, null], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(pearson([1, 2], [3])).toBeNull();
    expect(pearson([1, 1, 1], [2, 3, 4])).toBeNull();
  });

  it('measures Spearman rank correlation', () => {
    expect(spearman([1, 2, 3, 4], [1, 8, 27, 64])).toBeCloseTo(1, 12);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12);
    // Ties receive average ranks rather than an arbitrary order.
    const tied = spearman([1, 1, 2, 2], [1, 2, 3, 4]);
    expect(tied).toBeGreaterThan(0.8);
    expect(tied).toBeLessThan(1);
  });

  it('builds a symmetric matrix with unit diagonal', () => {
    const matrix = correlationMatrix([
      { name: 'a', values: [1, 2, 3, 4] },
      { name: 'b', values: [2, 4, 6, 8] },
      { name: 'c', values: [4, 3, 2, 1] },
    ]);
    expect(matrix.names).toEqual(['a', 'b', 'c']);
    expect(matrix.matrix[0][0]).toBe(1);
    expect(matrix.matrix[1][1]).toBe(1);
    expect(matrix.matrix[0][1]).toBeCloseTo(1, 12);
    expect(matrix.matrix[0][2]).toBeCloseTo(-1, 12);
    expect(matrix.matrix[0][1]).toBe(matrix.matrix[1][0]);
    expect(matrix.matrix[2][0]).toBe(matrix.matrix[0][2]);
  });

  it('scores profile similarity and buckets dependency strength', () => {
    expect(similarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 12);
    expect(similarity([1, 2, 3], [3, 2, 1])).toBeLessThan(0.5);
    expect(similarity([1, 1, 1], [5, 5, 5])).toBeCloseTo(1, 12);
    expect(similarity([1], [2])).toBe(0);

    const matrix = similarityMatrix([
      { name: 'a', values: [1, 2, 3, 4] },
      { name: 'b', values: [1, 2, 3, 4] },
      { name: 'c', values: [4, 3, 2, 1] },
    ]);
    expect(matrix.matrix[0][0]).toBe(1);
    expect(matrix.matrix[0][1]).toBeCloseTo(1, 12);
    expect(matrix.matrix[0][1]).toBe(matrix.matrix[1][0]);
    expect(matrix.matrix[0][2]).toBeLessThan(0.5);

    expect(dependencyStrength(0.92)).toBe('very strong');
    expect(dependencyStrength(-0.65)).toBe('strong');
    expect(dependencyStrength(0.45)).toBe('moderate');
    expect(dependencyStrength(0.25)).toBe('weak');
    expect(dependencyStrength(0.1)).toBe('negligible');
    expect(dependencyStrength(null)).toBe('negligible');
  });

  it('ranks the strongest relationships and honours the method switch', () => {
    const matrix = correlationMatrix(
      [
        { name: 'a', values: [1, 2, 3, 4] },
        { name: 'b', values: [2, 4, 6, 8] },
        { name: 'c', values: [1, 1.2, 1.1, 1.3] },
      ],
      'spearman'
    );
    const pairs = strongestPairs(matrix, 2);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].a).toBe('a');
    expect(pairs[0].b).toBe('b');
    expect(Math.abs(pairs[0].value)).toBeGreaterThanOrEqual(Math.abs(pairs[1].value));
  });
});

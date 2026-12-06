import { describe, expect, it } from 'vitest';
import {
  andersonDarling,
  categoryCounts,
  chiSquareGoodnessOfFit,
  chiSquareIndependence,
  chiSquareUpperTail,
  completeBlocks,
  contingency,
  fUpperTail,
  friedman,
  groupNumeric,
  independentT,
  jarqueBera,
  kruskalWallis,
  levene,
  mannWhitney,
  oneSampleT,
  oneWayAnova,
  oneWayManova,
  pairedT,
  pairedValues,
  tCritical,
  tCdf,
  tTwoSidedP,
  twoWayAnova,
  twoWayPoints,
  varianceFTest,
  wilcoxonSignedRank,
} from '../src/lib/tests';
import type { Row } from '../src/lib/types';

/** Published distribution critical values (0.975 t, 0.05 F and chi-square). */
describe('test distributions', () => {
  it('matches published t critical values', () => {
    expect(tCritical(4)).toBeCloseTo(2.7764, 3);
    expect(tCritical(9)).toBeCloseTo(2.2622, 3);
    expect(tCdf(2.7764, 4)).toBeCloseTo(0.975, 4);
    expect(tTwoSidedP(4.2426, 4)).toBeCloseTo(0.01324, 4);
    expect(tTwoSidedP(0, 10)).toBe(1);
  });

  it('matches published F and chi-square critical values', () => {
    expect(fUpperTail(4.103, 2, 10)).toBeCloseTo(0.05, 3);
    expect(fUpperTail(1, 5, 5)).toBeCloseTo(0.5, 3);
    expect(chiSquareUpperTail(7.815, 3)).toBeCloseTo(0.05, 3);
    expect(chiSquareUpperTail(0, 2)).toBe(1);
  });
});

describe('t tests', () => {
  const values = [1, 2, 3, 4, 5];

  it('runs a one-sample t-test against a hypothesized mean', () => {
    const result = oneSampleT(values, 0);
    expect(result.statistic).toBeCloseTo(4.2426, 4);
    expect(result.df).toBe(4);
    expect(result.p).toBeCloseTo(0.01324, 4);
    expect(result.significant).toBe(true);
    expect(result.effect?.value).toBeCloseTo(1.8974, 3);
    expect(result.n).toBe(5);
  });

  it('reports no difference at the sample mean', () => {
    const result = oneSampleT(values, 3);
    expect(result.statistic).toBe(0);
    expect(result.p).toBe(1);
    expect(result.significant).toBe(false);
  });

  it('runs a pooled independent-samples t-test', () => {
    const result = independentT(values, [2, 3, 4, 5, 6], { pooled: true });
    expect(result.statistic).toBeCloseTo(-1, 6);
    expect(result.df).toBe(8);
    expect(result.p).toBeCloseTo(0.3466, 4);
    expect(result.effect?.value).toBeCloseTo(-0.6325, 3);
  });

  it('runs a Welch t-test with fractional degrees of freedom', () => {
    const result = independentT([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]);
    expect(result.df).toBeCloseTo(4.08, 2);
    expect(result.statistic).toBeCloseTo(-3.7997, 3);
    expect(result.p).toBeCloseTo(0.0184, 3);
  });

  it('pairs rows by position for a paired t-test', () => {
    const result = pairedT([2, 3, 4, 5, 6], [1, 1, 1, 1, 1]);
    expect(result.statistic).toBeCloseTo(4.2426, 4);
    expect(result.df).toBe(4);
    expect(result.p).toBeCloseTo(0.01324, 4);
    expect(result.n).toBe(5);
  });

  it('refuses degenerate input', () => {
    expect(() => oneSampleT([1], 0)).toThrow(/at least 2/);
    expect(() => pairedT([1, 2], [1])).toThrow(/equally long/);
  });
});

describe('analysis of variance', () => {
  it('computes a one-way ANOVA with eta squared', () => {
    const result = oneWayAnova([
      { name: 'a', values: [1, 2, 3] },
      { name: 'b', values: [4, 5, 6] },
      { name: 'c', values: [7, 8, 9] },
    ]);
    expect(result.statistic).toBeCloseTo(27, 6);
    expect(result.df).toEqual([2, 6]);
    expect(result.p).toBeCloseTo(0.001, 6);
    expect(result.effect?.value).toBeCloseTo(0.9, 6);
    expect(result.notes.join(' ')).toMatch(/fewer than five/);
  });

  it('handles a constant response', () => {
    const result = oneWayAnova([
      { name: 'a', values: [1, 1] },
      { name: 'b', values: [1, 1] },
    ]);
    expect(result.statistic).toBe(0);
    expect(result.p).toBe(1);
  });

  it('decomposes a balanced two-way design', () => {
    const points = [
      { a: 'a1', b: 'b1', y: 1 },
      { a: 'a1', b: 'b1', y: 3 },
      { a: 'a1', b: 'b2', y: 5 },
      { a: 'a1', b: 'b2', y: 7 },
      { a: 'a2', b: 'b1', y: 3 },
      { a: 'a2', b: 'b1', y: 5 },
      { a: 'a2', b: 'b2', y: 7 },
      { a: 'a2', b: 'b2', y: 9 },
    ];
    const result = twoWayAnova(points, { factorA: 'Region', factorB: 'Segment' });
    const terms = result.terms ?? [];
    expect(terms.map((term) => term.label)).toEqual([
      'Region (first entered)',
      'Segment (second entered)',
      'Region × Segment interaction',
    ]);
    expect(terms[0].statistic).toBeCloseTo(4, 6);
    expect(terms[1].statistic).toBeCloseTo(16, 6);
    expect(terms[2].statistic).toBeCloseTo(0, 6);
    expect(terms[0].p).toBeCloseTo(0.1161, 3);
    expect(terms[1].p).toBeCloseTo(0.0161, 3);
    expect(terms[2].p).toBeCloseTo(1, 6);
    expect(result.n).toBe(8);
  });

  it('rejects an empty two-way cell', () => {
    const points = [
      { a: 'a1', b: 'b1', y: 1 },
      { a: 'a1', b: 'b2', y: 2 },
      { a: 'a2', b: 'b1', y: 3 },
    ];
    expect(() => twoWayAnova(points)).toThrow(/every cell/);
  });

  it('runs a one-way MANOVA with Wilks lambda', () => {
    const result = oneWayManova([
      {
        name: 'a',
        vectors: [
          [1, 2],
          [2, 1],
          [3, 3],
        ],
      },
      {
        name: 'b',
        vectors: [
          [5, 6],
          [6, 5],
          [7, 7],
        ],
      },
    ]);
    expect(result.statistic).toBeCloseTo(1 / 9, 6);
    expect(result.df).toBe(2);
    expect(result.p).toBeCloseTo(0.037, 3);
    expect(result.effect?.value).toBeCloseTo(8 / 9, 6);
  });
});

describe('chi-square tests', () => {
  it('runs a goodness-of-fit test with equal expected counts', () => {
    const result = chiSquareGoodnessOfFit([
      { label: 'a', count: 10 },
      { label: 'b', count: 20 },
      { label: 'c', count: 30 },
      { label: 'd', count: 40 },
    ]);
    expect(result.statistic).toBeCloseTo(20, 6);
    expect(result.df).toBe(3);
    expect(result.p).toBeCloseTo(0.00017, 5);
    expect(result.effect?.value).toBeCloseTo(Math.sqrt(0.2), 6);
  });

  it('runs a test of independence with Cramér V', () => {
    const result = chiSquareIndependence({
      rows: ['r1', 'r2'],
      columns: ['c1', 'c2'],
      matrix: [
        [10, 20],
        [30, 40],
      ],
    });
    expect(result.statistic).toBeCloseTo(0.7937, 4);
    expect(result.df).toBe(1);
    expect(result.p).toBeCloseTo(0.373, 3);
    expect(result.effect?.value).toBeCloseTo(0.0891, 3);
  });

  it('reports small expected counts and refuses a one-category table', () => {
    const result = chiSquareIndependence({
      rows: ['r1', 'r2'],
      columns: ['c1', 'c2'],
      matrix: [
        [1, 0],
        [0, 1],
      ],
    });
    expect(result.notes.join(' ')).toMatch(/below 5/);
    expect(() =>
      chiSquareIndependence({ rows: ['r1'], columns: ['c1', 'c2'], matrix: [[4, 6]] })
    ).toThrow(/two non-empty categories/);
  });
});

describe('rank tests', () => {
  it('uses the exact Mann-Whitney distribution for small untied samples', () => {
    const result = mannWhitney([1, 2, 3], [4, 5, 6]);
    expect(result.statistic).toBe(0);
    expect(result.p).toBeCloseTo(0.1, 6);
    expect(result.effect?.value).toBe(0);
    expect(result.notes.join(' ')).toMatch(/exact/);
  });

  it('corrects the Mann-Whitney approximation for ties', () => {
    const result = mannWhitney([1, 2, 2], [2, 3, 4]);
    expect(result.p).toBeGreaterThan(0);
    expect(result.p).toBeLessThan(1);
    expect(result.notes.join(' ')).toMatch(/normal approximation/);
    expect(result.summary).toContain('median');
  });

  it('uses the exact Wilcoxon signed-rank distribution', () => {
    const result = wilcoxonSignedRank([2, 3, 4, 5, 6], [1, 1, 1, 1, 1]);
    expect(result.statistic).toBe(0);
    expect(result.p).toBeCloseTo(0.0625, 6);
    expect(result.effect?.value).toBe(1);
  });

  it('runs Kruskal-Wallis and Friedman tests', () => {
    const kruskal = kruskalWallis([
      { name: 'a', values: [1, 2, 3] },
      { name: 'b', values: [4, 5, 6] },
      { name: 'c', values: [7, 8, 9] },
    ]);
    expect(kruskal.statistic).toBeCloseTo(7.2, 6);
    expect(kruskal.df).toBe(2);
    expect(kruskal.p).toBeCloseTo(0.02732, 4);

    const friedmanResult = friedman([
      [1, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect(friedmanResult.statistic).toBeCloseTo(8, 6);
    expect(friedmanResult.df).toBe(2);
    expect(friedmanResult.p).toBeCloseTo(0.01832, 4);
    expect(friedmanResult.effect?.value).toBeCloseTo(1, 6);
  });

  it('drops zero differences from the Wilcoxon ranking', () => {
    const result = wilcoxonSignedRank([2, 2, 3], [1, 2, 1]);
    expect(result.n).toBe(3);
    expect(result.notes.join(' ')).toMatch(/zero difference/);
  });
});

describe('assumption tests', () => {
  it('runs Jarque-Bera on a small symmetric sample', () => {
    const result = jarqueBera([1, 2, 3, 4, 5]);
    expect(result.statistic).toBeCloseTo(0.3521, 4);
    expect(result.df).toBe(2);
    expect(result.p).toBeCloseTo(0.8385, 3);
    expect(result.significant).toBe(false);
  });

  it('runs Anderson-Darling with the D’Agostino-Stephens p-value', () => {
    const result = andersonDarling([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result.statistic).toBeGreaterThan(0);
    expect(result.p).toBeGreaterThan(0);
    expect(result.p).toBeLessThan(1);
    expect(result.notes.join(' ')).toMatch(/D’Agostino/);
  });

  it('runs Levene and the two-sample variance F-test', () => {
    const leveneResult = levene([
      { name: 'a', values: [1, 2, 3, 4, 5] },
      { name: 'b', values: [10, 20, 30, 40, 50] },
    ]);
    expect(leveneResult.statistic).toBeCloseTo(8.249, 3);
    expect(leveneResult.p).toBeCloseTo(0.0207, 3);
    expect(leveneResult.significant).toBe(true);

    const fResult = varianceFTest([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]);
    expect(fResult.statistic).toBeCloseTo(0.01, 6);
    expect(fResult.p).toBeLessThan(0.01);

    const equal = varianceFTest([1, 2, 3, 4, 5], [2, 3, 4, 5, 6]);
    expect(equal.statistic).toBeCloseTo(1, 6);
    expect(equal.p).toBeCloseTo(1, 6);
  });

  it('refuses constant samples where variance is undefined', () => {
    expect(() => varianceFTest([2, 2], [3, 3])).toThrow(/constant/);
    expect(() => andersonDarling([1, 1, 1, 1, 1, 1, 1, 1])).toThrow(/variation/);
  });
});

describe('data shaping', () => {
  const rows: Row[] = [
    { Region: 'West', Segment: 'Retail', Sales: 10, Profit: 2 },
    { Region: 'East', Segment: 'Retail', Sales: 20, Profit: 4 },
    { Region: 'West', Segment: 'Corporate', Sales: 30, Profit: null },
    { Region: 'East', Segment: 'Corporate', Sales: 40, Profit: 8 },
    { Region: '', Segment: 'Retail', Sales: 50, Profit: 10 },
  ];

  it('groups numeric values by a factor, dropping blank keys', () => {
    const groups = groupNumeric(rows, 'Sales', 'Region');
    expect(groups.map((group) => group.name)).toEqual(['East', 'West']);
    expect(groups.map((group) => group.values)).toEqual([[20, 40], [10, 30]]);
  });

  it('builds category counts and a contingency table', () => {
    expect(categoryCounts(rows, 'Region')).toEqual([
      { label: 'East', count: 2 },
      { label: 'West', count: 2 },
      { label: '(blank)', count: 1 },
    ]);
    const table = contingency(rows, 'Region', 'Segment');
    expect(table.rows).toEqual(['East', 'West']);
    expect(table.columns).toEqual(['Corporate', 'Retail']);
    expect(table.matrix).toEqual([[1, 1], [1, 1]]);
  });

  it('pairs rows and keeps only complete repeated-measures blocks', () => {
    const pairs = pairedValues(rows, 'Sales', 'Profit');
    expect(pairs.first).toEqual([10, 20, 40, 50]);
    expect(pairs.second).toEqual([2, 4, 8, 10]);
    expect(completeBlocks(rows, ['Sales', 'Profit'])).toEqual([[10, 2], [20, 4], [40, 8], [50, 10]]);
    expect(completeBlocks(rows, ['Sales', 'Profit', 'Sales']).length).toBe(4);
  });

  it('builds two-way points with both factors and a finite measure', () => {
    expect(twoWayPoints(rows, 'Sales', 'Region', 'Segment')).toHaveLength(4);
    expect(twoWayPoints(rows, 'Profit', 'Region', 'Segment')).toHaveLength(3);
  });
});

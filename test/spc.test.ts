import { describe, expect, it } from 'vitest';
import { capability, cChart, individualsChart, pChart, ruleSummary, shapeDiagnostics, subgroupRuns, uChart, xbarRChart } from '../src/lib/spc';

const close = (actual: number, expected: number, digits = 6) =>
  expect(actual).toBeCloseTo(expected, digits);

describe('individuals and moving-range charts', () => {
  it('computes centre, moving-range sigma and 3σ limits', () => {
    const result = individualsChart([10, 12, 11, 13, 12]);
    close(result.mean, 11.6);
    close(result.mrBar, 1.5);
    close(result.individuals.sigma, 1.5 / 1.128);
    close(result.individuals.ucl, 11.6 + 3 * (1.5 / 1.128));
    close(result.individuals.lcl, 11.6 - 3 * (1.5 / 1.128));
    expect(result.movingRange.points.map((point) => point.value)).toEqual([2, 1, 2, 1]);
    expect(result.movingRange.points.map((point) => point.index)).toEqual([1, 2, 3, 4]);
    close(result.movingRange.ucl, 3.267 * 1.5);
    expect(result.movingRange.lcl).toBe(0);
    expect(result.individuals.violations).toEqual([]);
  });

  it('flags points beyond the control limits', () => {
    const result = individualsChart([10, 10, 10, 10, 10, 10, 100]);
    expect(result.individuals.points[result.individuals.points.length - 1].out).toBe(true);
    expect(result.individuals.violations.some((violation) => violation.rule === 1 && violation.index === 6)).toBe(true);
  });

  it('keeps missing positions and does not bridge moving ranges across a gap', () => {
    const result = individualsChart([10, 12, null, 11, 13]);
    close(result.mean, 11.5);
    close(result.mrBar, 2);
    close(result.individuals.sigma, 2 / 1.128);
    expect(result.present).toBe(4);
    expect(result.missing).toBe(1);
    expect(result.individuals.span).toBe(5);
    expect(result.individuals.points.map((point) => point.index)).toEqual([0, 1, 3, 4]);
    expect(result.movingRange.points.map((point) => point.index)).toEqual([1, 4]);
    expect(result.movingRange.points.map((point) => point.value)).toEqual([2, 2]);
  });

  it('does not run a rule window across a gap', () => {
    const result = individualsChart([0, 20, 20, 20, 20, null, 20, 20, 20, 20, 20]);
    expect(result.individuals.violations.some((violation) => violation.rule === 2)).toBe(false);
    expect(ruleSummary(result.individuals).some((entry) => entry.rule === 2)).toBe(false);
  });

  it('runs rule checks on the moving-range chart', () => {
    const result = individualsChart([10, 10, 10, 10, 10, 10, 100]);
    expect(result.movingRange.points.some((point) => point.out)).toBe(true);
    const summary = ruleSummary(result.movingRange);
    expect(summary.some((entry) => entry.rule === 1 && entry.first === 6)).toBe(true);
    expect(summary.length).toBeGreaterThan(0);
  });

  it('handles constant data without dividing by zero', () => {
    const result = individualsChart([5, 5, 5]);
    expect(result.individuals.sigma).toBe(0);
    expect(result.individuals.ucl).toBe(5);
    expect(result.individuals.lcl).toBe(5);
    expect(result.individuals.violations).toEqual([]);
  });
});

describe('X-bar and R charts', () => {
  it('uses subgroup means, ranges and the A2/D3/D4 constants', () => {
    const result = xbarRChart([1, 2, 3, 4, 5, 6], 2);
    expect(result.groups).toBe(3);
    expect(result.incomplete).toBe(0);
    expect(result.xbar.points.map((point) => point.value)).toEqual([1.5, 3.5, 5.5]);
    expect(result.range.points.map((point) => point.value)).toEqual([1, 1, 1]);
    close(result.grandMean, 3.5);
    close(result.rBar, 1);
    close(result.xbar.ucl, 3.5 + 1.88);
    close(result.xbar.lcl, 3.5 - 1.88);
    close(result.range.ucl, 3.267);
    close(result.range.lcl, 0);
  });

  it('drops the incomplete tail and clamps the subgroup size', () => {
    const result = xbarRChart(Array.from({ length: 12 }, (_, index) => index + 1), 5);
    expect(result.size).toBe(5);
    expect(result.groups).toBe(2);
    expect(result.incomplete).toBe(2);
    expect(subgroupRuns([1, 2, 3], 1)).toEqual({ groups: [{ values: [1, 2], start: 0 }], incomplete: 1 });
  });

  it('breaks subgroups at a gap instead of joining rows across it', () => {
    const result = xbarRChart([1, 2, 3, null, 4, 5, 6, 7], 4);
    expect(result.groups).toBe(1);
    expect(result.missing).toBe(1);
    expect(result.incomplete).toBe(3);
    expect(result.xbar.points.map((point) => point.value)).toEqual([5.5]);
    expect(result.range.points.map((point) => point.value)).toEqual([3]);
  });

  it('reports rows left over on each side of a gap', () => {
    const result = xbarRChart([1, 2, 3, 4, null, 5], 3);
    expect(result.groups).toBe(1);
    expect(result.missing).toBe(1);
    expect(result.incomplete).toBe(2);
    const runs = subgroupRuns([1, 2, null, 3, 4, 5], 2);
    expect(runs.groups).toEqual([
      { values: [1, 2], start: 0 },
      { values: [3, 4], start: 3 },
    ]);
    expect(runs.incomplete).toBe(1);
  });
});

describe('attribute p-chart', () => {
  it('computes proportions, p-bar and binomial limits', () => {
    const result = pChart([1, 0, 1, 0, 1, 1, 0, 0], 4);
    expect(result.groups).toBe(2);
    expect(result.inspected).toBe(8);
    expect(result.defective).toBe(4);
    close(result.rate, 0.5);
    close(result.chart.sigma, Math.sqrt(0.25 / 4));
    close(result.chart.ucl, 0.5 + 3 * Math.sqrt(0.25 / 4));
    expect(result.chart.lcl).toBe(0);
    expect(result.chart.points.map((point) => point.value)).toEqual([0.5, 0.5]);
  });

  it('breaks at unclassified rows and reports omitted rows', () => {
    const result = pChart([1, 0, null, 1, 0, 0], 2);
    expect(result.groups).toBe(2);
    expect(result.inspected).toBe(4);
    expect(result.defective).toBe(2);
    expect(result.missing).toBe(1);
    expect(result.incomplete).toBe(1);
    close(result.rate, 0.5);
  });

  it('counts defects per subgroup for a c-chart', () => {
    const result = cChart([1, 0, 1, 0, 1, 1, 0, 1], 4);
    expect(result.groups).toBe(2);
    expect(result.defective).toBe(5);
    expect(result.rate).toBe(2.5);
    expect(result.chart.points.map((point) => point.value)).toEqual([2, 3]);
    close(result.chart.ucl, 2.5 + 3 * Math.sqrt(2.5));
    expect(result.chart.lcl).toBe(0);
  });

  it('computes defects per unit from an exposure column', () => {
    const result = uChart([1, 0, 1, 0, 1, 1, 0, 0], [10, 10, 10, 10, 20, 20, 20, 20], 4);
    expect(result.groups).toBe(2);
    expect(result.defective).toBe(4);
    expect(result.inspected).toBe(120);
    close(result.rate, 4 / 120);
    close(result.chart.points[0].value, 0.05);
    close(result.chart.points[1].value, 0.025);
    close(result.chart.sigma, Math.sqrt((4 / 120) / 60));
    expect(result.chart.lcl).toBe(0);
  });

  it('breaks a u-chart at a missing exposure value', () => {
    const result = uChart([1, 0, 1, 0, 1, 0], [5, 5, null, 5, 5, 5], 2);
    expect(result.groups).toBe(2);
    expect(result.missing).toBe(1);
    expect(result.incomplete).toBe(1);
  });

  it('returns zero-width limits when nothing is defective', () => {
    const result = pChart([0, 0, 0, 0], 2);
    expect(result.rate).toBe(0);
    expect(result.chart.sigma).toBe(0);
    expect(result.chart.ucl).toBe(0);
    expect(result.chart.lcl).toBe(0);
    expect(result.chart.violations).toEqual([]);
  });
});

describe('distribution diagnostics', () => {
  it('reports skewness and lag-1 autocorrelation', () => {
    const rising = shapeDiagnostics([1, 2, 3, 4, 5]);
    close(rising.autocorrelation!, 1);
    const skewed = shapeDiagnostics([1, 1, 1, 10]);
    expect(skewed.skewness!).toBeGreaterThan(1);
  });

  it('skips pairs separated by a gap and returns null for constant data', () => {
    const gapped = shapeDiagnostics([1, 2, null, 4, 5, 6, 7]);
    expect(gapped.autocorrelation!).toBeGreaterThan(0.99);
    const constant = shapeDiagnostics([5, 5, 5, 5]);
    expect(constant.skewness).toBeNull();
    expect(constant.autocorrelation).toBeNull();
  });
});

describe('capability and rules', () => {
  it('computes Cp/Cpk from the within sigma and Pp/Ppk from the overall sigma', () => {
    const values = [8, 9, 10, 11, 12];
    const result = capability(values, 5, 15, 1.5);
    close(result.cp!, 10 / 9);
    close(result.cpk!, 5 / 4.5);
    close(result.pp!, 10 / (6 * 1.5811388300841898));
    close(result.ppk!, 5 / (3 * 1.5811388300841898));
    expect(result.below).toBe(0);
    expect(result.above).toBe(0);
    expect(result.inSpec).toBe(5);
  });

  it('supports a one-sided specification and counts defects', () => {
    const result = capability([8, 9, 10, 11, 12], null, 10, 1.5);
    expect(result.cp).toBeNull();
    close(result.cpk!, (10 - 10) / (3 * 1.5));
    expect(result.above).toBe(2);
    expect(result.inSpec).toBe(3);
  });

  it('returns no capability for a degenerate sigma', () => {
    const result = capability([5, 5, 5], 4, 6, 0);
    expect(result.cp).toBeNull();
    expect(result.cpk).toBeNull();
    expect(result.pp).toBeNull();
    expect(result.inSpec).toBe(3);
  });

  it('summarizes each rule once with its first offending point', () => {
    const result = individualsChart([10, 10, 10, 10, 10, 10, 100]);
    const summary = ruleSummary(result.individuals);
    expect(summary[0].rule).toBe(1);
    expect(summary[0].count).toBe(1);
    expect(summary[0].first).toBe(6);
  });
});

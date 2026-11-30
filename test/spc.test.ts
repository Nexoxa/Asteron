import { describe, expect, it } from 'vitest';
import { capability, individualsChart, ruleSummary, subgroups, xbarRChart } from '../src/lib/spc';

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
    close(result.movingRange.ucl, 3.267 * 1.5);
    expect(result.movingRange.lcl).toBe(0);
    expect(result.individuals.violations).toEqual([]);
  });

  it('flags points beyond the control limits', () => {
    const result = individualsChart([10, 10, 10, 10, 10, 10, 100]);
    expect(result.individuals.points[result.individuals.points.length - 1].out).toBe(true);
    expect(result.individuals.violations.some((violation) => violation.rule === 1 && violation.index === 6)).toBe(true);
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
    expect(result.skipped).toBe(0);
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
    expect(result.skipped).toBe(2);
    expect(subgroups([1, 2, 3], 1)).toEqual([[1, 2]]);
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

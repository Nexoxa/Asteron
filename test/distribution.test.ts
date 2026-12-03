import { describe, expect, it } from 'vitest';
import {
  binomialCdf,
  binomialPmf,
  exponentialCdf,
  exponentialPdf,
  fitNormal,
  kernelDensity,
  ksComparison,
  normalCdf,
  normalPdf,
  normalQq,
  normalQuantile,
  poissonCdf,
  poissonPmf,
  weibullCdf,
  weibullPdf,
} from '../src/lib/distribution';

const close = (actual: number, expected: number, digits = 6) =>
  expect(actual).toBeCloseTo(expected, digits);

describe('normal distribution', () => {
  it('matches published standard-normal values', () => {
    close(normalCdf(0), 0.5);
    close(normalCdf(1), 0.841344746);
    close(normalCdf(1.96), 0.975002105);
    close(normalCdf(-1.96), 0.024997895);
    close(normalPdf(0), 0.39894228);
  });

  it('scales with the fitted mean and standard deviation', () => {
    close(normalCdf(110, 100, 10), 0.841344746);
    close(normalCdf(5, 5, 2), 0.5);
  });

  it('inverts the CDF and returns infinities outside (0, 1)', () => {
    close(normalQuantile(0.975), 1.959963985, 8);
    close(normalQuantile(normalCdf(0.4)), 0.4, 6);
    expect(normalQuantile(0)).toBe(-Infinity);
    expect(normalQuantile(1)).toBe(Infinity);
  });

  it('does not divide by a zero spread', () => {
    expect(normalCdf(3, 0, 0)).toBe(0);
    expect(normalPdf(3, 0, 0)).toBe(0);
  });
});

describe('discrete distributions', () => {
  it('matches the binomial reference values', () => {
    close(binomialPmf(5, 10, 0.5), 252 / 1024);
    close(binomialCdf(5, 10, 0.5), 638 / 1024);
    close(binomialCdf(10, 10, 0.25), 1);
    expect(binomialPmf(11, 10, 0.5)).toBe(0);
    expect(binomialPmf(-1, 10, 0.5)).toBe(0);
  });

  it('matches the Poisson reference values', () => {
    close(poissonPmf(2, 2), 2 * Math.exp(-2));
    close(poissonCdf(3, 2), 0.857123460);
    expect(poissonPmf(1.5, 2)).toBe(0);
    expect(poissonCdf(3, 0)).toBe(0);
  });
});

describe('continuous distributions', () => {
  it('matches exponential and Weibull reference values', () => {
    close(exponentialCdf(1, 1), 1 - Math.exp(-1));
    close(exponentialPdf(1, 2), 2 * Math.exp(-2));
    close(weibullCdf(1, 1, 1), 1 - Math.exp(-1));
    close(weibullCdf(2, 2, 1), 1 - Math.exp(-4));
    close(weibullPdf(1, 1, 1), Math.exp(-1));
  });

  it('treats negative x as outside the support', () => {
    expect(exponentialPdf(-1, 1)).toBe(0);
    expect(exponentialCdf(-1, 1)).toBe(0);
    expect(weibullPdf(-1, 2, 3)).toBe(0);
    expect(weibullCdf(-1, 2, 3)).toBe(0);
  });
});

describe('fitting and probability plots', () => {
  it('fits the normal moments and survives empty or constant samples', () => {
    const fit = fitNormal([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(fit.count).toBe(8);
    close(fit.mean, 5);
    close(fit.sd, Math.sqrt(32 / 7));
    expect(fitNormal([])).toMatchObject({ mean: 0, sd: 0, count: 0 });
    expect(fitNormal([3, 3, 3]).sd).toBe(0);
  });

  it('places Q-Q points at the expected normal quantiles', () => {
    const points = normalQq([3, 1, 2]);
    expect(points.map((point) => point.sample)).toEqual([1, 2, 3]);
    close(points[0].theoretical, -0.967421566, 6);
    close(points[1].theoretical, 0, 9);
    close(points[2].theoretical, 0.967421566, 6);
    expect(normalQq([])).toEqual([]);
  });

  it('estimates a density that integrates to roughly one', () => {
    const points = kernelDensity([1, 2, 2, 3, 4, 5]);
    expect(points.length).toBe(40);
    const step = points[1].x - points[0].x;
    const area = points.reduce((total, point) => total + point.y * step, 0);
    close(area, 1, 2);
    expect(kernelDensity([])).toEqual([]);
    expect(kernelDensity([2, 2, 2]).every((point) => Number.isFinite(point.y))).toBe(true);
  });
});

describe('distribution comparison', () => {
  it('reports no distance for identical samples and maximum distance for disjoint ones', () => {
    expect(ksComparison([1, 2, 3], [1, 2, 3]).d).toBe(0);
    expect(ksComparison([1, 2, 3], [4, 5, 6]).d).toBe(1);
  });

  it('uses the 5% asymptotic critical value', () => {
    const result = ksComparison([1, 2, 3, 4], [5, 6, 7, 8, 9, 10]);
    close(result.critical, 1.36 * Math.sqrt(10 / 24));
    expect(result.significant).toBe(true);
    expect(result.n1).toBe(4);
    expect(result.n2).toBe(6);
  });

  it('does not claim a comparison without both samples', () => {
    const result = ksComparison([], [1, 2]);
    expect(result.significant).toBe(false);
    expect(result.critical).toBe(Infinity);
  });
});

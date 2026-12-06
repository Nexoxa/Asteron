import { describe, expect, it } from 'vitest';
import {
  fitExponential,
  fitLinear,
  fitLogistic,
  fitRegression,
  residualSummary,
} from '../src/lib/regression';
import type { Row } from '../src/lib/types';

const rows = (values: Record<string, number>[]) => values as unknown as Row[];

describe('simple linear regression', () => {
  const data = rows([
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 5 },
    { x: 4, y: 4 },
    { x: 5, y: 5 },
  ]);

  it('matches a hand-computed least-squares fit', () => {
    const model = fitLinear(data, 'y', ['x']);
    expect(model.coefficients[0].term).toBe('(Intercept)');
    expect(model.coefficients[0].estimate).toBeCloseTo(2.2, 10);
    expect(model.coefficients[1].estimate).toBeCloseTo(0.6, 10);
    expect(model.fit.r2).toBeCloseTo(0.6, 10);
    expect(model.fit.residualSE).toBeCloseTo(0.8944272, 6);
    expect(model.fit.f).toBeCloseTo(4.5, 10);
    expect(model.fit.fP).toBeCloseTo(0.1237, 3);
    expect(model.fit.df).toBe(3);
    expect(model.fitted[0]).toBeCloseTo(2.8, 10);
    expect(model.residuals[0]).toBeCloseTo(-0.8, 10);
  });

  it('reports coefficient standard errors and t statistics', () => {
    const model = fitLinear(data, 'y', ['x']);
    expect(model.coefficients[1].se).toBeCloseTo(Math.sqrt(0.08), 8);
    expect(model.coefficients[1].statistic).toBeCloseTo(3 / Math.sqrt(2), 8);
    expect(model.coefficients[1].low).toBeCloseTo(0.6 - 3.182446 * Math.sqrt(0.08), 4);
    expect(model.coefficients[1].high).toBeCloseTo(0.6 + 3.182446 * Math.sqrt(0.08), 4);
  });

  it('predicts with a confidence interval inside the prediction interval', () => {
    const model = fitLinear(data, 'y', ['x']);
    expect(model.predict({ x: 3 })).toBeCloseTo(4, 10);
    const interval = model.interval?.({ x: 3 }) ?? null;
    expect(interval).not.toBeNull();
    expect(interval!.fit).toBeCloseTo(4, 10);
    expect(interval!.meanLow).toBeLessThan(interval!.fit);
    expect(interval!.meanHigh).toBeGreaterThan(interval!.fit);
    expect(interval!.low).toBeLessThan(interval!.meanLow);
    expect(interval!.high).toBeGreaterThan(interval!.meanHigh);
    expect(interval!.low).toBeCloseTo(4 - 3.182446 * Math.sqrt(0.8 * 1.2), 4);
  });
});

describe('multiple linear regression', () => {
  // Orthogonal predictors make the coefficients the univariate slopes.
  const data = rows([
    { x1: -2, x2: 1, y: 1 },
    { x1: -1, x2: -2, y: 3 },
    { x1: 0, x2: 0, y: 5 },
    { x1: 1, x2: 2, y: 7 },
    { x1: 2, x2: -1, y: 9 },
  ]);

  it('estimates both slopes and the intercept', () => {
    const model = fitLinear(data, 'y', ['x1', 'x2']);
    expect(model.coefficients.map((coefficient) => coefficient.term)).toEqual(['(Intercept)', 'x1', 'x2']);
    expect(model.coefficients[0].estimate).toBeCloseTo(5, 10);
    expect(model.coefficients[1].estimate).toBeCloseTo(2, 10);
    expect(model.coefficients[2].estimate).toBeCloseTo(0, 10);
    expect(model.fit.r2).toBeCloseTo(1, 10);
    expect(model.fit.df).toBe(2);
    expect(model.predict({ x1: 3, x2: 4 })).toBeCloseTo(11, 10);
  });

  it('keeps residuals orthogonal to every predictor', () => {
    const noisy = rows([
      { x1: 1, x2: 2, y: 2 },
      { x1: 2, x2: 1, y: 5 },
      { x1: 3, x2: 4, y: 6 },
      { x1: 4, x2: 3, y: 11 },
      { x1: 5, x2: 6, y: 12 },
      { x1: 6, x2: 5, y: 17 },
    ]);
    const model = fitLinear(noisy, 'y', ['x1', 'x2']);
    for (const predictor of ['x1', 'x2']) {
      const total = model.residuals.reduce((sum, residual, index) => sum + residual * noisy[index][predictor], 0);
      expect(total).toBeCloseTo(0, 8);
    }
    const sumZero = model.residuals.reduce((sum, residual) => sum + residual, 0);
    expect(sumZero).toBeCloseTo(0, 8);
  });
});

describe('polynomial regression', () => {
  const data = rows([
    { x: -2, y: 4 },
    { x: -1, y: 1 },
    { x: 0, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 4 },
  ]);

  it('recovers an exact quadratic and improves on a line', () => {
    const quadratic = fitLinear(data, 'y', ['x'], { kind: 'polynomial', degree: 2 });
    expect(quadratic.coefficients[0].estimate).toBeCloseTo(0, 8);
    expect(quadratic.coefficients[1].estimate).toBeCloseTo(0, 8);
    expect(quadratic.coefficients[2].estimate).toBeCloseTo(1, 8);
    expect(quadratic.fit.r2).toBeCloseTo(1, 8);
    expect(quadratic.predict({ x: 3 })).toBeCloseTo(9, 8);
    const linear = fitLinear(data, 'y', ['x']);
    expect(linear.fit.r2).toBeCloseTo(0, 8);
    expect(quadratic.fit.r2!).toBeGreaterThan(linear.fit.r2!);
  });
});

describe('exponential regression', () => {
  it('recovers a known growth curve with Gauss-Newton', () => {
    const data = rows([0, 1, 2, 3, 4].map((x) => ({ x, y: 3 * Math.exp(0.5 * x) })));
    const model = fitExponential(data, 'y', 'x');
    expect(model.coefficients[0].estimate).toBeCloseTo(3, 5);
    expect(model.coefficients[1].estimate).toBeCloseTo(0.5, 5);
    expect(model.fit.r2).toBeCloseTo(1, 8);
    expect(model.predict({ x: 2 })).toBeCloseTo(3 * Math.exp(1), 5);
    expect(model.interval?.({ x: 2 })?.low).toBeLessThanOrEqual(model.predict({ x: 2 }));
  });

  it('refuses non-positive outcomes and too few rows', () => {
    expect(() => fitExponential(rows([{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 2, y: 3 }]), 'y', 'x')).toThrow(/positive outcome/);
    expect(() => fitExponential(rows([{ x: 0, y: 1 }, { x: 1, y: 2 }]), 'y', 'x')).toThrow(/three complete rows/);
  });
});

describe('logistic regression', () => {
  // Saturated 2x2 table: p(1|x=0)=1/4, p(1|x=1)=3/4, so the log odds ratio is ln 9.
  const data = rows([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 1, y: 1 },
    { x: 1, y: 1 },
  ]);

  it('matches the closed-form 2x2 maximum-likelihood fit', () => {
    const model = fitLogistic(data, 'y', ['x']);
    expect(model.coefficients[0].estimate).toBeCloseTo(Math.log(1 / 3), 5);
    expect(model.coefficients[1].estimate).toBeCloseTo(Math.log(9), 5);
    expect(model.predict({ x: 0 })).toBeCloseTo(0.25, 6);
    expect(model.predict({ x: 1 })).toBeCloseTo(0.75, 6);
    expect(model.fit.pseudoR2).toBeCloseTo(0.18872, 4);
    expect(model.fit.f).toBeCloseTo(2.092994, 4);
    expect(model.fit.fP).toBeCloseTo(0.1479, 3);
  });

  it('satisfies the score equations at the estimate', () => {
    const model = fitLogistic(data, 'y', ['x']);
    const score = data.reduce(
      (total, row) => {
        const probability = model.predict({ x: row.x });
        return [total[0] + (row.y - probability), total[1] + row.x * (row.y - probability)];
      },
      [0, 0]
    );
    expect(score[0]).toBeCloseTo(0, 6);
    expect(score[1]).toBeCloseTo(0, 6);
  });

  it('refuses a non-binary or single-class outcome', () => {
    expect(() => fitLogistic(rows([{ x: 1, y: 0 }, { x: 2, y: 2 }, { x: 3, y: 1 }]), 'y', ['x'])).toThrow(/0\/1 outcome/);
    expect(() => fitLogistic(rows([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }]), 'y', ['x'])).toThrow(/both 0 and 1/);
  });
});

describe('regression diagnostics and guards', () => {
  it("reports leverage, Cook's distance and residual order statistics", () => {
    const data = rows([
      { x: 1, y: 1 },
      { x: 2, y: 3 },
      { x: 3, y: 5 },
      { x: 4, y: 4 },
      { x: 5, y: 9 },
    ]);
    const model = fitRegression(data, 'y', ['x']);
    expect(model.diagnostics.maxLeverage).toBeGreaterThan(0);
    expect(model.diagnostics.maxLeverage).toBeLessThanOrEqual(1);
    expect(model.diagnostics.maxCook).toBeGreaterThanOrEqual(0);
    expect(model.diagnostics.highLeverage).toBeGreaterThanOrEqual(0);
    const summary = residualSummary(model.residuals);
    expect(summary.min).toBeLessThanOrEqual(summary.q1);
    expect(summary.q1).toBeLessThanOrEqual(summary.median);
    expect(summary.median).toBeLessThanOrEqual(summary.q3);
    expect(summary.q3).toBeLessThanOrEqual(summary.max);
  });

  it('keeps a constant outcome defined for prediction', () => {
    const model = fitLinear(rows([{ x: 1, y: 4 }, { x: 2, y: 4 }, { x: 3, y: 4 }]), 'y', ['x']);
    expect(model.fit.r2).toBeCloseTo(1, 10);
    expect(model.fit.f).toBeNull();
    expect(model.predict({ x: 9 })).toBeCloseTo(4, 10);
  });

  it('rejects empty samples, collinear predictors and too few rows', () => {
    expect(() => fitLinear([], 'y', ['x'])).toThrow(/at least 3 complete rows/);
    expect(() => fitLinear(rows([{ x: 1, y: 2 }]), 'y', ['x'])).toThrow(/at least 3 complete rows/);
    const duplicate = rows([
      { x1: 1, x2: 1, y: 2 },
      { x1: 2, x2: 2, y: 4 },
      { x1: 3, x2: 3, y: 6 },
      { x1: 4, x2: 4, y: 8 },
    ]);
    expect(() => fitLinear(duplicate, 'y', ['x1', 'x2'])).toThrow(/collinear/);
    expect(() => fitRegression(rows([{ x: 1, y: 2 }]), 'y', ['x'], { kind: 'polynomial', degree: 2 })).toThrow(/at least 4 complete rows/);
  });
});

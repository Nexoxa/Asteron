import { describe, expect, it } from 'vitest';
import { fitOnAxes, fitPoints } from '../src/lib/fit';
import { variation } from '../src/lib/variation';

describe('analytical overlays', () => {
  it('recovers an exact linear fit', () => {
    const fit = fitPoints([{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }], 'linear');
    expect(fit).not.toBeNull();
    expect(fit!.predict(4)).toBeCloseTo(9, 10);
    expect(fit!.r2).toBeCloseTo(1, 10);
    expect(fit!.n).toBe(3);
  });

  it('recovers a quadratic curve', () => {
    const fit = fitPoints([0, 1, 2, 3].map((x) => ({ x, y: (x + 1) ** 2 })), 'quadratic');
    expect(fit).not.toBeNull();
    expect(fit!.predict(4)).toBeCloseTo(25, 8);
    expect(fit!.r2).toBeCloseTo(1, 8);
  });

  it('recovers an exponential curve on positive values', () => {
    const fit = fitPoints([0, 1, 2, 3].map((x) => ({ x, y: 2 * Math.exp(0.5 * x) })), 'exponential');
    expect(fit).not.toBeNull();
    expect(fit!.predict(4)).toBeCloseTo(2 * Math.exp(2), 8);
    expect(fit!.r2).toBeCloseTo(1, 8);
  });

  it('refuses degenerate or insufficient data', () => {
    expect(fitPoints([{ x: 1, y: 1 }], 'linear')).toBeNull();
    expect(fitPoints([{ x: 1, y: 1 }, { x: 1, y: 2 }], 'linear')).toBeNull();
    expect(fitPoints([{ x: 0, y: 1 }, { x: 1, y: 2 }], 'quadratic')).toBeNull();
    expect(fitPoints([{ x: 0, y: -1 }, { x: 1, y: -2 }], 'exponential')).toBeNull();
  });

  it('fits a log axis in log space', () => {
    const points = [1, 10, 100, 1000].map((x) => ({ x, y: 3 * x ** 2 }));
    const fit = fitOnAxes(points, 'linear', { logX: true, logY: true });
    expect(fit).not.toBeNull();
    expect(fit!.predict(3)).toBeCloseTo(Math.log10(3 * 10 ** 6), 8);
    expect(fit!.r2).toBeCloseTo(1, 8);
  });

  it('drops non-positive points from a log axis fit', () => {
    const fit = fitOnAxes([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 10, y: 5 }], 'linear', { logX: true });
    expect(fit!.n).toBe(2);
    // predict takes the transformed x, so log10(10) = 1 predicts log10(y) = 5.
    expect(10 ** fit!.predict(1)).toBeCloseTo(1e5, 6);
  });

  it('refuses an exponential model on a log Y axis', () => {
    const points = [{ x: 1, y: 1 }, { x: 2, y: 4 }];
    expect(fitOnAxes(points, 'exponential', { logY: true })).toBeNull();
    expect(fitOnAxes(points, 'exponential')).not.toBeNull();
  });

  it('computes bar variation widths', () => {
    expect(variation([1, 2, 3], 'sd')).toBeCloseTo(1, 10);
    expect(variation([1, 2, 3], 'se')).toBeCloseTo(1 / Math.sqrt(3), 10);
    expect(variation([1, 2, 3], 'ci')).toBeCloseTo(1.96 / Math.sqrt(3), 10);
    expect(variation([4], 'se')).toBeNull();
  });
});

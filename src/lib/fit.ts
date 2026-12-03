import type { FitKind } from './types';

export type FitPoint = { x: number; y: number };
export type FitResult = { kind: FitKind; predict: (x: number) => number; r2: number; n: number };
export type FitAxes = { logX?: boolean; logY?: boolean };

function rSquared(points: FitPoint[], predict: (x: number) => number): number {
  const mean = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let total = 0;
  let residual = 0;
  for (const p of points) {
    const predicted = predict(p.x);
    if (!Number.isFinite(predicted)) return 0;
    total += (p.y - mean) ** 2;
    residual += (p.y - predicted) ** 2;
  }
  return total === 0 ? 1 : Math.max(0, Math.min(1, 1 - residual / total));
}

/** Solve a 3x3 linear system by Gaussian elimination with partial pivoting. */
function solve3(matrix: number[][], vector: number[]): [number, number, number] | null {
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let row = col + 1; row < 3; row++) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < 4; k++) a[row][k] -= factor * a[col][k];
    }
  }
  const out = [0, 0, 0];
  for (let row = 2; row >= 0; row--) {
    let sum = a[row][3];
    for (let col = row + 1; col < 3; col++) sum -= a[row][col] * out[col];
    out[row] = sum / a[row][row];
  }
  return [out[0], out[1], out[2]];
}

/**
 * Fit the points in the space the axes draw in, so a log axis is fitted on
 * log-transformed values and the curve lands where the points are plotted.
 * An exponential model is defined on raw values, so it is refused for a log Y.
 */
export function fitOnAxes(points: FitPoint[], kind: FitKind, axes: FitAxes = {}): FitResult | null {
  if (kind === 'exponential' && axes.logY) return null;
  const transform = (p: FitPoint): FitPoint => ({
    x: axes.logX ? Math.log10(p.x) : p.x,
    y: axes.logY ? Math.log10(p.y) : p.y,
  });
  return fitPoints(points.map(transform), kind);
}

export function fitPoints(points: FitPoint[], kind: FitKind): FitResult | null {
  const usable = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = usable.length;
  if (n < (kind === 'quadratic' ? 3 : 2)) return null;
  if (new Set(usable.map((p) => p.x)).size < 2) return null;

  if (kind === 'quadratic') {
    let sx = 0, sx2 = 0, sx3 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0;
    for (const p of usable) {
      const x2 = p.x * p.x;
      sx += p.x;
      sx2 += x2;
      sx3 += x2 * p.x;
      sx4 += x2 * x2;
      sy += p.y;
      sxy += p.x * p.y;
      sx2y += x2 * p.y;
    }
    const coefficients = solve3(
      [
        [n, sx, sx2],
        [sx, sx2, sx3],
        [sx2, sx3, sx4],
      ],
      [sy, sxy, sx2y]
    );
    if (!coefficients) return null;
    const [a, b, c] = coefficients;
    const predict = (x: number) => a + b * x + c * x * x;
    return { kind, predict, r2: rSquared(usable, predict), n };
  }

  if (kind === 'exponential') {
    const positive = usable.filter((p) => p.y > 0);
    if (positive.length < 2 || new Set(positive.map((p) => p.x)).size < 2) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of positive) {
      const ly = Math.log(p.y);
      sx += p.x;
      sy += ly;
      sxx += p.x * p.x;
      sxy += p.x * ly;
    }
    const count = positive.length;
    const denom = count * sxx - sx * sx;
    if (Math.abs(denom) < 1e-12) return null;
    const slope = (count * sxy - sx * sy) / denom;
    const intercept = (sy - slope * sx) / count;
    const predict = (x: number) => Math.exp(intercept + slope * x);
    return { kind, predict, r2: rSquared(positive, predict), n: positive.length };
  }

  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of usable) {
    sx += p.x;
    sy += p.y;
    sxx += p.x * p.x;
    sxy += p.x * p.y;
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const predict = (x: number) => intercept + slope * x;
  return { kind, predict, r2: rSquared(usable, predict), n };
}

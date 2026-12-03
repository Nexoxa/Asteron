import { mean, stdDev } from './stats';

/**
 * Probability distributions, fitting and comparison helpers.
 *
 * Every function is pure and closed-form (or a stable numeric approximation)
 * so results can be checked against published tables in the tests. Inputs are
 * defensive: empty samples and zero spread return neutral values rather than
 * NaN, which keeps the statistics panel rendering on degenerate selections.
 */

const SQRT_2PI = Math.sqrt(2 * Math.PI);
const SQRT_2 = Math.SQRT2;

/** Abramowitz & Stegun 7.1.26, |error| < 1.5e-7. */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}

export function normalPdf(x: number, meanValue = 0, sd = 1): number {
  if (!(sd > 0) || !Number.isFinite(x)) return 0;
  const z = (x - meanValue) / sd;
  return Math.exp(-0.5 * z * z) / (sd * SQRT_2PI);
}

export function normalCdf(x: number, meanValue = 0, sd = 1): number {
  if (!(sd > 0) || !Number.isFinite(x)) return 0;
  return 0.5 * (1 + erf((x - meanValue) / (sd * SQRT_2)));
}

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export function normalQuantile(p: number): number {
  if (!(p > 0) || !(p < 1)) return p <= 0 ? -Infinity : Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - low) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function logFactorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return 0;
  let total = 0;
  for (let i = 2; i <= n; i++) total += Math.log(i);
  return total;
}

/** Keeps a pathological trial count from turning a probability readout into a long loop. */
const MAX_TERMS = 10000;

export function binomialPmf(k: number, n: number, p: number): number {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n > MAX_TERMS || k < 0 || k > n || p < 0 || p > 1) return 0;
  const logPmf = logFactorial(n) - logFactorial(k) - logFactorial(n - k) + k * Math.log(p || 1e-300) + (n - k) * Math.log(1 - p || 1e-300);
  return Math.exp(logPmf);
}

export function binomialCdf(k: number, n: number, p: number): number {
  if (!Number.isInteger(n) || n < 0 || n > MAX_TERMS || p < 0 || p > 1) return 0;
  const top = Math.min(n, Math.floor(k));
  let total = 0;
  for (let i = 0; i <= top; i++) total += binomialPmf(i, n, p);
  return Math.min(1, total);
}

export function poissonPmf(k: number, lambda: number): number {
  if (!Number.isInteger(k) || k < 0 || !(lambda > 0)) return 0;
  return Math.exp(k * Math.log(lambda) - lambda - logFactorial(k));
}

export function poissonCdf(k: number, lambda: number): number {
  const top = Math.min(MAX_TERMS, Math.floor(k));
  let total = 0;
  for (let i = 0; i <= top; i++) total += poissonPmf(i, lambda);
  return Math.min(1, total);
}

export function exponentialPdf(x: number, rate: number): number {
  if (!(rate > 0) || x < 0) return 0;
  return rate * Math.exp(-rate * x);
}

export function exponentialCdf(x: number, rate: number): number {
  if (!(rate > 0) || x < 0) return 0;
  return 1 - Math.exp(-rate * x);
}

export function weibullPdf(x: number, shape: number, scale: number): number {
  if (!(shape > 0) || !(scale > 0) || x < 0) return 0;
  const ratio = x / scale;
  return (shape / scale) * Math.pow(ratio, shape - 1) * Math.exp(-Math.pow(ratio, shape));
}

export function weibullCdf(x: number, shape: number, scale: number): number {
  if (!(shape > 0) || !(scale > 0) || x < 0) return 0;
  return 1 - Math.exp(-Math.pow(x / scale, shape));
}

export type NormalFit = { mean: number; sd: number; count: number };

/** Method-of-moments normal fit; zero spread reports sd 0 and the panel explains it. */
export function fitNormal(values: number[]): NormalFit {
  const usable = values.filter((value) => Number.isFinite(value));
  return { mean: mean(usable), sd: stdDev(usable), count: usable.length };
}

/** Gaussian kernel density estimate over `points` evenly spaced values. */
export function kernelDensity(values: number[], points = 40, bandwidth?: number): { x: number; y: number }[] {
  const usable = values.filter((value) => Number.isFinite(value));
  if (!usable.length) return [];
  const sorted = [...usable].sort((a, b) => a - b);
  const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
  const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];
  const spreads = [stdDev(usable), (q3 - q1) / 1.34].filter((value) => value > 0);
  const base = spreads.length ? Math.min(...spreads) : 1;
  const h = bandwidth && bandwidth > 0 ? bandwidth : 0.9 * base * Math.pow(usable.length, -0.2);
  const lo = Math.min(...usable) - h * 3;
  const hi = Math.max(...usable) + h * 3;
  const step = (hi - lo) / Math.max(1, points - 1);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < points; i++) {
    const x = lo + step * i;
    let density = 0;
    for (const value of usable) {
      const z = (x - value) / h;
      density += Math.exp(-0.5 * z * z);
    }
    out.push({ x, y: density / (usable.length * h * SQRT_2PI) });
  }
  return out;
}

/** Standard-normal Q-Q coordinates: theoretical quantile against the ordered sample. */
export function normalQq(values: number[]): { theoretical: number; sample: number }[] {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  return sorted.map((sample, index) => ({ theoretical: normalQuantile((index + 0.5) / sorted.length), sample }));
}

export type Comparison = { d: number; critical: number; significant: boolean; n1: number; n2: number };

/**
 * Two-sample Kolmogorov-Smirnov comparison. `critical` is the 5% asymptotic
 * value 1.36 * sqrt((n1 + n2) / (n1 * n2)); a D above it rejects "same
 * distribution" at that level.
 */
export function ksComparison(a: number[], b: number[]): Comparison {
  const xs = a.filter((value) => Number.isFinite(value)).sort((x, y) => x - y);
  const ys = b.filter((value) => Number.isFinite(value)).sort((x, y) => x - y);
  const n1 = xs.length;
  const n2 = ys.length;
  if (!n1 || !n2) return { d: 0, critical: Infinity, significant: false, n1, n2 };
  let i = 0;
  let j = 0;
  let d = 0;
  while (i < n1 && j < n2) {
    const value = Math.min(xs[i], ys[j]);
    while (i < n1 && xs[i] <= value) i++;
    while (j < n2 && ys[j] <= value) j++;
    d = Math.max(d, Math.abs(i / n1 - j / n2));
  }
  const critical = 1.36 * Math.sqrt((n1 + n2) / (n1 * n2));
  return { d, critical, significant: d > critical, n1, n2 };
}

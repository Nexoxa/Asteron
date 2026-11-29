import type { Column, Row } from './types';

/**
 * Descriptive statistics and correlation helpers.
 *
 * Every function is pure and works on plain numbers so the results can be
 * tested against an independent reference. Missing or non-finite values are
 * dropped before a calculation runs.
 *
 * Conventions:
 * - `variance` and `stdDev` are sample statistics (divide by n - 1).
 * - `skewness` is the population moment coefficient g1, `kurtosis` is excess
 *   kurtosis (g2 - 3). Both are 0 for a constant sample.
 * - Percentiles use linear interpolation between order statistics.
 */

export type FrequencyBin = { lo: number; hi: number; label: string; count: number };

export type Summary = {
  count: number;
  missing: number;
  sum: number;
  min: number;
  max: number;
  range: number;
  mean: number;
  median: number;
  modes: number[];
  variance: number;
  stdDev: number;
  stdError: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number;
  kurtosis: number;
};

export function numericValues(rows: Row[], column: string): number[] {
  const values: number[] = [];
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (Number.isFinite(value)) values.push(value);
  }
  return values;
}

export function missingCount(rows: Row[], column: string): number {
  let missing = 0;
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '' || (typeof raw === 'number' && !Number.isFinite(raw))) {
      missing++;
    }
  }
  return missing;
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function mean(values: number[]): number {
  return values.length ? sum(values) / values.length : 0;
}

/** Linear-interpolated percentile, `p` in [0, 100]. Input must be sorted. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const clamped = Math.max(0, Math.min(100, p));
  const index = ((sorted.length - 1) * clamped) / 100;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  const weight = index - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  return percentile([...values].sort((a, b) => a - b), 50);
}

/** Every value that shares the highest frequency, ascending. */
export function modes(values: number[]): number[] {
  if (!values.length) return [];
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = 0;
  for (const count of counts.values()) best = Math.max(best, count);
  if (best <= 1) return [];
  return Array.from(counts.entries())
    .filter(([, count]) => count === best)
    .map(([value]) => value)
    .sort((a, b) => a - b);
}

export function variance(values: number[], sample = true): number {
  if (values.length < (sample ? 2 : 1)) return 0;
  const avg = mean(values);
  const total = values.reduce((acc, value) => acc + (value - avg) ** 2, 0);
  return total / (values.length - (sample ? 1 : 0));
}

export function stdDev(values: number[], sample = true): number {
  return Math.sqrt(variance(values, sample));
}

export function stdError(values: number[]): number {
  return values.length ? stdDev(values) / Math.sqrt(values.length) : 0;
}

export function skewness(values: number[]): number {
  if (values.length < 3) return 0;
  const avg = mean(values);
  const m2 = values.reduce((acc, value) => acc + (value - avg) ** 2, 0) / values.length;
  if (m2 === 0) return 0;
  const m3 = values.reduce((acc, value) => acc + (value - avg) ** 3, 0) / values.length;
  return m3 / Math.pow(m2, 1.5);
}

export function kurtosis(values: number[]): number {
  if (values.length < 4) return 0;
  const avg = mean(values);
  const m2 = values.reduce((acc, value) => acc + (value - avg) ** 2, 0) / values.length;
  if (m2 === 0) return 0;
  const m4 = values.reduce((acc, value) => acc + (value - avg) ** 4, 0) / values.length;
  return m4 / (m2 * m2) - 3;
}

export function describe(values: number[], missing = 0): Summary {
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  const spread = sorted.length ? sorted[sorted.length - 1] - sorted[0] : 0;
  return {
    count: sorted.length,
    missing,
    sum: sum(sorted),
    min: sorted.length ? sorted[0] : 0,
    max: sorted.length ? sorted[sorted.length - 1] : 0,
    range: spread,
    mean: mean(sorted),
    median: percentile(sorted, 50),
    modes: modes(sorted),
    variance: variance(sorted),
    stdDev: stdDev(sorted),
    stdError: stdError(sorted),
    q1,
    q3,
    iqr: q3 - q1,
    skewness: skewness(sorted),
    kurtosis: kurtosis(sorted),
  };
}

/** Equal-width frequency bins. */
export function frequency(values: number[], binCount = 10): FrequencyBin[] {
  if (!values.length || binCount < 1) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = (max - min) / binCount || 1;
  const bins: FrequencyBin[] = Array.from({ length: binCount }, (_, index) => {
    const lo = min + index * width;
    return { lo, hi: lo + width, label: formatBin(min, lo, lo + width), count: 0 };
  });
  for (const value of values) {
    let index = Math.floor((value - min) / width);
    if (index >= binCount) index = binCount - 1;
    if (index < 0) index = 0;
    bins[index].count++;
  }
  return bins;
}

function formatBin(min: number, lo: number, hi: number): string {
  const decimals = Math.abs(min) >= 100 ? 0 : Math.abs(min) >= 1 ? 1 : 3;
  return `${lo.toFixed(decimals)}–${hi.toFixed(decimals)}`;
}

export type CumulativeBin = FrequencyBin & { cumulative: number; cumulativePct: number };

/** Adds running counts, which is what a cumulative distribution plots. */
export function cumulativeFrequency(bins: FrequencyBin[]): CumulativeBin[] {
  const total = bins.reduce((acc, bin) => acc + bin.count, 0);
  let running = 0;
  return bins.map((bin) => {
    running += bin.count;
    return { ...bin, cumulative: running, cumulativePct: total ? (running / total) * 100 : 0 };
  });
}

type Nullable = number | null | undefined;

function pairs(x: Nullable[], y: Nullable[]): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const length = Math.min(x.length, y.length);
  for (let index = 0; index < length; index++) {
    const a = x[index];
    const b = y[index];
    if (a === null || a === undefined || b === null || b === undefined) continue;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    xs.push(a as number);
    ys.push(b as number);
  }
  return { xs, ys };
}

/** Pearson product-moment correlation over pairwise-complete observations. */
export function pearson(x: Nullable[], y: Nullable[]): number | null {
  const { xs, ys } = pairs(x, y);
  if (xs.length < 2) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let index = 0; index < xs.length; index++) {
    const dx = xs[index] - mx;
    const dy = ys[index] - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  if (vx === 0 || vy === 0) return null;
  return cov / Math.sqrt(vx * vy);
}

function ranks(values: number[]): number[] {
  const order = values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value || a.index - b.index);
  const result: number[] = new Array(values.length);
  let position = 0;
  while (position < order.length) {
    let end = position;
    while (end + 1 < order.length && order[end + 1].value === order[position].value) end++;
    const average = (position + end) / 2 + 1;
    for (let cursor = position; cursor <= end; cursor++) result[order[cursor].index] = average;
    position = end + 1;
  }
  return result;
}

/** Spearman rank correlation with average ranks for ties. */
export function spearman(x: Nullable[], y: Nullable[]): number | null {
  const { xs, ys } = pairs(x, y);
  if (xs.length < 2) return null;
  return pearson(ranks(xs), ranks(ys));
}

export type Series = { name: string; values: Nullable[] };
export type CorrelationMatrix = { names: string[]; matrix: (number | null)[][] };

/**
 * Pairwise correlation matrix. `method` selects Pearson (linear) or Spearman
 * (monotonic) and each cell may be null when a pair has no usable spread.
 */
export function correlationMatrix(series: Series[], method: 'pearson' | 'spearman' = 'pearson'): CorrelationMatrix {
  const names = series.map((entry) => entry.name);
  const matrix: (number | null)[][] = names.map(() => names.map(() => null));
  const compute = method === 'spearman' ? spearman : pearson;
  for (let row = 0; row < series.length; row++) {
    for (let col = row; col < series.length; col++) {
      const value = row === col ? 1 : compute(series[row].values, series[col].values);
      matrix[row][col] = value;
      matrix[col][row] = value;
    }
  }
  return { names, matrix };
}

/** Standard scores (mean 0, unit population standard deviation). */
export function zScores(values: number[]): number[] {
  if (!values.length) return [];
  const avg = mean(values);
  const sd = Math.sqrt(variance(values, false));
  if (sd === 0) return values.map(() => 0);
  return values.map((value) => (value - avg) / sd);
}

/**
 * Profile similarity in [0, 1]: 1/(1 + d), where d is the root-mean-square
 * difference between the two z-scored profiles over shared rows. Unlike a
 * correlation this is sensitive to level shifts as well as shape.
 */
export function similarity(x: Nullable[], y: Nullable[]): number {
  const { xs, ys } = pairs(x, y);
  if (xs.length < 2) return 0;
  const zx = zScores(xs);
  const zy = zScores(ys);
  let total = 0;
  for (let index = 0; index < zx.length; index++) total += (zx[index] - zy[index]) ** 2;
  const distance = Math.sqrt(total / zx.length);
  return 1 / (1 + distance);
}

export type SimilarityMatrix = { names: string[]; matrix: number[][] };

export function similarityMatrix(series: Series[]): SimilarityMatrix {
  const names = series.map((entry) => entry.name);
  const matrix: number[][] = names.map(() => names.map(() => 0));
  for (let row = 0; row < series.length; row++) {
    for (let col = row; col < series.length; col++) {
      const value = row === col ? 1 : similarity(series[row].values, series[col].values);
      matrix[row][col] = value;
      matrix[col][row] = value;
    }
  }
  return { names, matrix };
}

export type Strength = 'very strong' | 'strong' | 'moderate' | 'weak' | 'negligible';

/** Buckets a correlation coefficient into a plain-language dependency band. */
export function dependencyStrength(coefficient: number | null): Strength {
  const magnitude = Math.abs(coefficient ?? 0);
  if (coefficient === null || !Number.isFinite(coefficient)) return 'negligible';
  if (magnitude >= 0.8) return 'very strong';
  if (magnitude >= 0.6) return 'strong';
  if (magnitude >= 0.4) return 'moderate';
  if (magnitude >= 0.2) return 'weak';
  return 'negligible';
}

export type RankedPair = { a: string; b: string; value: number };

/** Strongest off-diagonal correlations, sorted by absolute strength. */
export function strongestPairs(correlation: CorrelationMatrix, limit = 5): RankedPair[] {
  const found: RankedPair[] = [];
  for (let row = 0; row < correlation.names.length; row++) {
    for (let col = row + 1; col < correlation.names.length; col++) {
      const value = correlation.matrix[row][col];
      if (value === null || !Number.isFinite(value)) continue;
      found.push({ a: correlation.names[row], b: correlation.names[col], value });
    }
  }
  return found.sort((x, y) => Math.abs(y.value) - Math.abs(x.value)).slice(0, limit);
}

/** Numeric columns of a dataset, in declaration order. */
export function numericColumns(columns: Column[]): string[] {
  return columns.filter((column) => column.type === 'number').map((column) => column.name);
}

import type { Column, Row } from './types';
import { mean, numericValues, skewness, kurtosis, stdDev, variance } from './stats';
import { normalCdf } from './distribution';

/**
 * Hypothesis tests and the distributions they need.
 *
 * Every calculation is pure and works on plain numbers so the results can be
 * checked against published tables. Two conventions are worth stating up
 * front:
 *
 * - Every test reports a two-sided p-value and treats p < 0.05 as significant.
 * - Small-sample exact p-values are used for the Mann-Whitney and Wilcoxon
 *   tests when there are no ties; otherwise a continuity-corrected normal
 *   approximation is used and the result notes say so.
 */

const SIGMA = 0.05;

// ---------- special functions ----------

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012,
  9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** log Γ(x) by the Lanczos approximation (x > 0). */
export function lgamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const z = x - 1;
  let sum = LANCZOS[0];
  const t = z + 7.5;
  for (let index = 1; index < LANCZOS.length; index++) sum += LANCZOS[index] / (z + index);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Continued fraction for the regularized incomplete beta (Numerical Recipes). */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const MAX_ITERATIONS = 300;
  const EPS = 3e-14;
  const TINY = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITERATIONS; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incompleteBeta(a: number, b: number, x: number): number {
  if (!(a > 0) || !(b > 0) || !Number.isFinite(x)) return 0;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logBeta =
    lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const front = Math.exp(logBeta);
  if (x < (a + 1) / (a + b + 2)) return (front * betaContinuedFraction(a, b, x)) / a;
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Lower regularized incomplete gamma P(a, x) by series / continued fraction. */
function lowerGamma(a: number, x: number): number {
  if (!(a > 0) || x < 0) return 0;
  if (x === 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let delta = sum;
    for (let n = 1; n < 500; n++) {
      ap++;
      delta *= x / ap;
      sum += delta;
      if (Math.abs(delta) < Math.abs(sum) * 3e-14) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  const TINY = 1e-300;
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-14) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

export function chiSquareCdf(x: number, df: number): number {
  if (!(df > 0) || x <= 0) return 0;
  return lowerGamma(df / 2, x / 2);
}

export function chiSquareUpperTail(x: number, df: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.min(1, Math.max(0, 1 - chiSquareCdf(x, df)));
}

/** Student t CDF. */
export function tCdf(t: number, df: number): number {
  if (!(df > 0) || !Number.isFinite(t)) return t > 0 ? 1 : 0;
  const tail = 0.5 * incompleteBeta(df / 2, 0.5, df / (df + t * t));
  return t >= 0 ? 1 - tail : tail;
}

/** Two-sided p-value for a t statistic. */
export function tTwoSidedP(t: number, df: number): number {
  if (!(df > 0)) return 1;
  if (!Number.isFinite(t)) return 0;
  return Math.min(1, Math.max(0, incompleteBeta(df / 2, 0.5, df / (df + t * t))));
}

/** Upper-tail p-value for an F statistic. */
export function fUpperTail(f: number, df1: number, df2: number): number {
  if (!(df1 > 0) || !(df2 > 0)) return 1;
  if (!Number.isFinite(f)) return 0;
  if (f <= 0) return 1;
  return Math.min(1, Math.max(0, incompleteBeta(df2 / 2, df1 / 2, df2 / (df2 + df1 * f))));
}

/** Inverse two-sided critical t for a confidence level (0.975 by default). */
export function tCritical(df: number, probability = 0.975): number {
  if (!(df > 0)) return 0;
  let lo = 0;
  let hi = 1e4;
  for (let index = 0; index < 120; index++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < probability) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function normalTwoSidedP(z: number): number {
  return Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
}

// ---------- shared shapes ----------

export type Group = { name: string; values: number[] };

export type TestTerm = {
  label: string;
  statistic: number;
  df1: number;
  df2: number;
  p: number;
  effect: number;
};

export type TestOutcome = {
  test: string;
  statistic: number;
  statisticLabel: string;
  df: number | [number, number];
  /** Label for `df` when the number is a sample size rather than degrees of freedom. */
  dfLabel?: string;
  p: number;
  significant: boolean;
  effect?: { label: string; value: number };
  summary: string;
  notes: string[];
  n: number;
  terms?: TestTerm[];
};

function clean(values: number[]): number[] {
  return values.filter((value) => Number.isFinite(value));
}

function requireSample(values: number[], minimum: number, what: string): number[] {
  const usable = clean(values);
  if (usable.length < minimum) {
    throw new Error(`${what} needs at least ${minimum} values; ${usable.length} available.`);
  }
  return usable;
}

function format(value: number, digits = 2): string {
  if (Number.isNaN(value)) return '—';
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pPhrase(p: number): string {
  if (!Number.isFinite(p)) return 'p unavailable';
  return p < 0.0001 ? 'p < 0.0001' : `p = ${p.toFixed(4)}`;
}

function verdict(p: number): string {
  return p < SIGMA ? 'reject H₀ at 5%' : 'do not reject H₀ at 5%';
}

function summarizeGroups(groups: Group[], limit = 8): string {
  const shown = groups.slice(0, limit).map((group) => `${group.name} ${format(mean(group.values))}`).join(' · ');
  return groups.length > limit ? `${shown} · … ${groups.length - limit} more groups` : shown;
}

/** Ranks with average ties, plus the tie sizes for corrections. */
function rank(values: number[]): { ranks: number[]; ties: number[] } {
  const order = values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value || a.index - b.index);
  const ranks = new Array<number>(values.length);
  const ties: number[] = [];
  let position = 0;
  while (position < order.length) {
    let end = position;
    while (end + 1 < order.length && order[end + 1].value === order[position].value) end++;
    const size = end - position + 1;
    if (size > 1) ties.push(size);
    const average = (position + end) / 2 + 1;
    for (let cursor = position; cursor <= end; cursor++) ranks[order[cursor].index] = average;
    position = end + 1;
  }
  return { ranks, ties };
}

function tieCorrection(ties: number[]): number {
  return ties.reduce((total, size) => total + size ** 3 - size, 0);
}

// ---------- data shaping ----------

/** Non-empty category labels in first-seen order. */
export function categoryLevels(rows: Row[], column: string): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    seen.add(String(raw));
  }
  return Array.from(seen);
}

/** Numeric values per group, sorted by label. Blank keys are dropped. */
export function groupNumeric(rows: Row[], measure: string, factor: string): Group[] {
  const map = new Map<string, number[]>();
  for (const row of rows) {
    const key = row[factor];
    const raw = row[measure];
    if (key === null || key === undefined || key === '') continue;
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    const label = String(key);
    const values = map.get(label) ?? [];
    values.push(value);
    map.set(label, values);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([name, values]) => ({ name, values }));
}

/** Category counts, with blanks collected under `(blank)`. */
export function categoryCounts(rows: Row[], column: string): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const raw = row[column];
    const label = raw === null || raw === undefined || raw === '' ? '(blank)' : String(raw);
    map.set(label, (map.get(label) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([label, count]) => ({ label, count }));
}

export type Contingency = { rows: string[]; columns: string[]; matrix: number[][] };

/** Cross-tabulation of two categorical columns; rows with a blank side are dropped. */
export function contingency(rows: Row[], rowColumn: string, columnColumn: string): Contingency {
  const rowLabels = new Set<string>();
  const columnLabels = new Set<string>();
  const counts = new Map<string, number>();
  for (const row of rows) {
    const a = row[rowColumn];
    const b = row[columnColumn];
    if (a === null || a === undefined || a === '' || b === null || b === undefined || b === '') continue;
    const rowLabel = String(a);
    const columnLabel = String(b);
    rowLabels.add(rowLabel);
    columnLabels.add(columnLabel);
    const key = `${rowLabel}\u0000${columnLabel}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rowNames = Array.from(rowLabels).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const columnNames = Array.from(columnLabels).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const matrix = rowNames.map((rowLabel) =>
    columnNames.map((columnLabel) => counts.get(`${rowLabel}\u0000${columnLabel}`) ?? 0)
  );
  return { rows: rowNames, columns: columnNames, matrix };
}

/** Pairwise-complete numeric values from two columns. */
export function pairedValues(rows: Row[], first: string, second: string): { first: number[]; second: number[] } {
  const a: number[] = [];
  const b: number[] = [];
  for (const row of rows) {
    const rawA = row[first];
    const rawB = row[second];
    if (rawA === null || rawA === undefined || rawA === '') continue;
    if (rawB === null || rawB === undefined || rawB === '') continue;
    const x = Number(rawA);
    const y = Number(rawB);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    a.push(x);
    b.push(y);
  }
  return { first: a, second: b };
}

/** Complete numeric rows across every named column, for repeated-measures tests. */
export function completeBlocks(rows: Row[], columns: string[]): number[][] {
  const blocks: number[][] = [];
  for (const row of rows) {
    const block: number[] = [];
    let complete = true;
    for (const column of columns) {
      const raw = row[column];
      const value = Number(raw);
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(value)) {
        complete = false;
        break;
      }
      block.push(value);
    }
    if (complete) blocks.push(block);
  }
  return blocks;
}

export type TwoWayPoint = { a: string; b: string; y: number };

export function twoWayPoints(rows: Row[], measure: string, factorA: string, factorB: string): TwoWayPoint[] {
  const points: TwoWayPoint[] = [];
  for (const row of rows) {
    const a = row[factorA];
    const b = row[factorB];
    const raw = row[measure];
    const value = Number(raw);
    if (a === null || a === undefined || a === '') continue;
    if (b === null || b === undefined || b === '') continue;
    if (raw === null || raw === undefined || raw === '' || !Number.isFinite(value)) continue;
    points.push({ a: String(a), b: String(b), y: value });
  }
  return points;
}

// ---------- t tests ----------

export function oneSampleT(values: number[], hypothesizedMean = 0): TestOutcome {
  const usable = requireSample(values, 2, 'A one-sample t-test');
  const n = usable.length;
  const avg = mean(usable);
  const sd = stdDev(usable);
  const se = sd / Math.sqrt(n);
  const difference = avg - hypothesizedMean;
  const t = se === 0 ? (difference === 0 ? 0 : difference > 0 ? Infinity : -Infinity) : difference / se;
  const df = n - 1;
  const p = tTwoSidedP(t, df);
  const critical = tCritical(df);
  const margin = se === 0 ? 0 : critical * se;
  const notes: string[] = [];
  if (se === 0) notes.push('The sample is constant, so the t statistic is degenerate.');
  if (n < 30) notes.push('Small sample: the interval assumes an approximately normal population.');
  return {
    test: 'One-sample t-test',
    statistic: t,
    statisticLabel: 't',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: "Cohen's d", value: sd === 0 ? 0 : difference / sd },
    summary: `Mean ${format(avg)} vs hypothesized ${format(hypothesizedMean)} · difference ${format(
      difference
    )} (95% CI ${format(difference - margin)} to ${format(difference + margin)}) · n = ${n} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n,
  };
}

export function independentT(
  first: number[],
  second: number[],
  options: { pooled?: boolean } = {}
): TestOutcome {
  const a = requireSample(first, 2, 'An independent-samples t-test (first group)');
  const b = requireSample(second, 2, 'An independent-samples t-test (second group)');
  const pooled = options.pooled ?? false;
  const n1 = a.length;
  const n2 = b.length;
  const mean1 = mean(a);
  const mean2 = mean(b);
  const var1 = variance(a);
  const var2 = variance(b);
  const difference = mean1 - mean2;
  const se1 = var1 / n1;
  const se2 = var2 / n2;
  const se = Math.sqrt(se1 + se2);
  let df: number;
  let t: number;
  if (pooled) {
    df = n1 + n2 - 2;
    const pooledVariance = ((n1 - 1) * var1 + (n2 - 1) * var2) / df;
    const pooledSe = Math.sqrt(pooledVariance * (1 / n1 + 1 / n2));
    t = pooledSe === 0 ? (difference === 0 ? 0 : difference > 0 ? Infinity : -Infinity) : difference / pooledSe;
  } else {
    df =
      (se1 + se2) ** 2 /
      ((se1 ** 2) / (n1 - 1) + (se2 ** 2) / (n2 - 1));
    t = se === 0 ? (difference === 0 ? 0 : difference > 0 ? Infinity : -Infinity) : difference / se;
  }
  if (!Number.isFinite(df) || df <= 0) df = n1 + n2 - 2;
  const p = tTwoSidedP(t, df);
  const critical = tCritical(df);
  const margin = critical * se;
  const pooledSd = Math.sqrt(((n1 - 1) * var1 + (n2 - 1) * var2) / (n1 + n2 - 2));
  const notes: string[] = [
    pooled
      ? "Pooled-variance t-test: assumes both populations share a variance."
      : "Welch's t-test: does not assume equal variances, and its degrees of freedom are fractional.",
  ];
  if (n1 < 30 || n2 < 30) notes.push('Small samples: the interval assumes approximately normal populations.');
  if (se === 0) notes.push('Both groups are constant, so the t statistic is degenerate.');
  return {
    test: pooled ? 'Independent-samples t-test (pooled)' : "Independent-samples t-test (Welch)",
    statistic: t,
    statisticLabel: 't',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: "Cohen's d", value: pooledSd === 0 ? 0 : difference / pooledSd },
    summary: `Mean ${format(mean1)} vs ${format(mean2)} · difference ${format(difference)} (95% CI ${format(
      difference - margin
    )} to ${format(difference + margin)}) · n = ${n1} + ${n2} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n: n1 + n2,
  };
}

export function pairedT(before: number[], after: number[]): TestOutcome {
  if (before.length !== after.length) throw new Error('A paired t-test needs two equally long columns.');
  const differences: number[] = [];
  for (let index = 0; index < before.length; index++) {
    if (Number.isFinite(before[index]) && Number.isFinite(after[index])) differences.push(before[index] - after[index]);
  }
  const usable = requireSample(differences, 2, 'A paired t-test');
  const n = usable.length;
  const avg = mean(usable);
  const sd = stdDev(usable);
  const se = sd / Math.sqrt(n);
  const t = se === 0 ? (avg === 0 ? 0 : avg > 0 ? Infinity : -Infinity) : avg / se;
  const df = n - 1;
  const p = tTwoSidedP(t, df);
  const critical = tCritical(df);
  const margin = se === 0 ? 0 : critical * se;
  const notes: string[] = [];
  if (se === 0) notes.push('Every pair has the same difference, so the t statistic is degenerate.');
  if (n < 30) notes.push('Small sample: the interval assumes approximately normal differences.');
  return {
    test: 'Paired-samples t-test',
    statistic: t,
    statisticLabel: 't',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: "Cohen's dz", value: sd === 0 ? 0 : avg / sd },
    summary: `Mean difference ${format(avg)} (95% CI ${format(avg - margin)} to ${format(
      avg + margin
    )}) · ${n} pairs · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n,
  };
}

// ---------- ANOVA ----------

export function oneWayAnova(groups: Group[]): TestOutcome {
  if (groups.length < 2) throw new Error('A one-way ANOVA needs at least two groups.');
  const usableGroups = groups
    .map((group) => ({ name: group.name, values: clean(group.values) }))
    .filter((group) => group.values.length > 0);
  const n = usableGroups.reduce((total, group) => total + group.values.length, 0);
  const k = usableGroups.length;
  if (k < 2) throw new Error('A one-way ANOVA needs at least two non-empty groups.');
  if (k > 30) {
    throw new Error(`A one-way ANOVA needs a factor with at most 30 groups; this column has ${k}. Pick a coarser column.`);
  }
  if (n - k < 1) throw new Error('A one-way ANOVA needs more observations than groups.');
  const grand = mean(usableGroups.flatMap((group) => group.values));
  let ssBetween = 0;
  let ssWithin = 0;
  for (const group of usableGroups) {
    const groupMean = mean(group.values);
    ssBetween += group.values.length * (groupMean - grand) ** 2;
    ssWithin += group.values.reduce((total, value) => total + (value - groupMean) ** 2, 0);
  }
  const df1 = k - 1;
  const df2 = n - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  const f = msWithin === 0 ? (msBetween > 0 ? Infinity : 0) : msBetween / msWithin;
  const p = fUpperTail(f, df1, df2);
  const total = ssBetween + ssWithin;
  const notes: string[] = [];
  if (msWithin === 0) notes.push('No within-group variation: the F statistic is degenerate.');
  if (usableGroups.some((group) => group.values.length < 5)) {
    notes.push('Some groups have fewer than five values; the F test is sensitive to non-normality in small groups.');
  }
  if (new Set(usableGroups.map((group) => group.values.length)).size > 1) {
    notes.push('Group sizes differ; each group is weighted by its own count.');
  }
  return {
    test: 'One-way ANOVA',
    statistic: f,
    statisticLabel: 'F',
    df: [df1, df2],
    p,
    significant: p < SIGMA,
    effect: { label: 'Eta squared', value: total === 0 ? 0 : ssBetween / total },
    summary: `Group means ${summarizeGroups(usableGroups)} · n = ${n} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n,
  };
}

function solveLinear(matrix: number[][], vector: number[]): number[] {
  const size = matrix.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    if (Math.abs(rows[pivot][column]) < 1e-10) {
      throw new Error('The factor combination is collinear (an empty or aliased cell); the model cannot be estimated.');
    }
    if (pivot !== column) [rows[pivot], rows[column]] = [rows[column], rows[pivot]];
    const scale = rows[column][column];
    for (let index = column; index <= size; index++) rows[column][index] /= scale;
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = rows[row][column];
      if (factor === 0) continue;
      for (let index = column; index <= size; index++) rows[row][index] -= factor * rows[column][index];
    }
  }
  return rows.map((row) => row[size]);
}

/** Residual sum of squares for a least-squares fit of `y` on `design`. */
function regressionSse(design: number[][], y: number[]): number {
  if (!design.length) return 0;
  const width = design[0].length;
  const xtx: number[][] = Array.from({ length: width }, () => new Array(width).fill(0));
  const xty: number[] = new Array(width).fill(0);
  for (let row = 0; row < design.length; row++) {
    const values = design[row];
    for (let j = 0; j < width; j++) {
      xty[j] += values[j] * y[row];
      for (let k = j; k < width; k++) xtx[j][k] += values[j] * values[k];
    }
  }
  for (let j = 0; j < width; j++) for (let k = 0; k < j; k++) xtx[j][k] = xtx[k][j];
  const beta = solveLinear(xtx, xty);
  let sse = 0;
  for (let row = 0; row < design.length; row++) {
    let fitted = 0;
    for (let j = 0; j < width; j++) fitted += design[row][j] * beta[j];
    sse += (y[row] - fitted) ** 2;
  }
  return Math.max(0, sse);
}

export function twoWayAnova(
  points: TwoWayPoint[],
  options: { maxLevels?: number; factorA?: string; factorB?: string } = {}
): TestOutcome {
  const maxLevels = options.maxLevels ?? 12;
  const factorA = options.factorA ?? 'Factor A';
  const factorB = options.factorB ?? 'Factor B';
  if (!points.length) throw new Error('A two-way ANOVA needs a numeric measure and two factors.');
  const aLevels = Array.from(new Set(points.map((point) => point.a))).sort((x, y) =>
    x.localeCompare(y, undefined, { numeric: true })
  );
  const bLevels = Array.from(new Set(points.map((point) => point.b))).sort((x, y) =>
    x.localeCompare(y, undefined, { numeric: true })
  );
  if (aLevels.length < 2 || bLevels.length < 2) {
    throw new Error('A two-way ANOVA needs at least two levels in each factor.');
  }
  if (aLevels.length > maxLevels || bLevels.length > maxLevels) {
    throw new Error(`Use factors with at most ${maxLevels} levels each (this pair has ${aLevels.length} × ${bLevels.length}).`);
  }
  const counts = new Map<string, number>();
  for (const point of points) {
    const key = `${point.a}\u0000${point.b}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const emptyCells: string[] = [];
  for (const a of aLevels) {
    for (const b of bLevels) {
      if (!counts.get(`${a}\u0000${b}`)) emptyCells.push(`${a} × ${b}`);
    }
  }
  if (emptyCells.length) {
    throw new Error(
      `A two-way ANOVA needs an observation in every cell; ${emptyCells.length} combination${
        emptyCells.length === 1 ? ' is' : 's are'
      } empty (${emptyCells.slice(0, 3).join(', ')}${emptyCells.length > 3 ? '…' : ''}).`
    );
  }
  const y = points.map((point) => point.y);
  const aIndex = new Map(aLevels.map((level, index) => [level, index]));
  const bIndex = new Map(bLevels.map((level, index) => [level, index]));
  const build = (intercept: boolean, withB: boolean, withInteraction: boolean): number[][] =>
    points.map((point) => {
      const row: number[] = intercept ? [1] : [];
      const ai = aIndex.get(point.a) ?? 0;
      const bi = bIndex.get(point.b) ?? 0;
      for (let index = 1; index < aLevels.length; index++) row.push(ai === index ? 1 : 0);
      if (withB) for (let index = 1; index < bLevels.length; index++) row.push(bi === index ? 1 : 0);
      if (withInteraction) {
        for (let a = 1; a < aLevels.length; a++) {
          for (let b = 1; b < bLevels.length; b++) row.push(ai === a && bi === b ? 1 : 0);
        }
      }
      return row;
    });
  // Type I decomposition: intercept → A → B → A×B.
  const sseIntercept = regressionSse(points.map(() => [1]), y);
  const sseABaseline = regressionSse(build(true, false, false), y);
  const sseMain = regressionSse(build(true, true, false), y);
  const sseFull = regressionSse(build(true, true, true), y);
  const dfA = aLevels.length - 1;
  const dfB = bLevels.length - 1;
  const dfAB = dfA * dfB;
  const dfError = points.length - aLevels.length * bLevels.length;
  if (dfError < 1) {
    throw new Error(
      `A two-way ANOVA needs more than one observation per cell: ${points.length} rows for ${aLevels.length} × ${bLevels.length} cells.`
    );
  }
  const ssA = sseIntercept - sseABaseline;
  const ssB = sseABaseline - sseMain;
  const ssAB = sseMain - sseFull;
  const ssError = sseFull;
  const msError = ssError / dfError;
  const term = (label: string, ss: number, df1: number, df2: number): TestTerm => {
    const ms = ss / df1;
    const f = msError === 0 ? (ms > 0 ? Infinity : 0) : ms / msError;
    return {
      label,
      statistic: f,
      df1,
      df2,
      p: fUpperTail(f, df1, df2),
      effect: ss + ssError === 0 ? 0 : ss / (ss + ssError),
    };
  };
  const terms = [
    term(`${factorA} (first entered)`, ssA, dfA, dfError),
    term(`${factorB} (second entered)`, ssB, dfB, dfError),
    term(`${factorA} × ${factorB} interaction`, ssAB, dfAB, dfError),
  ];
  const primary = terms.reduce((best, current) => (current.p < best.p ? current : best), terms[0]);
  const notes = [
    'Type I (sequential) sums of squares: A, then B, then the interaction. For unequal cell sizes the order matters.',
    'Partial eta squared is reported per term (SS effect / (SS effect + SS residual)).',
  ];
  return {
    test: 'Two-way ANOVA',
    statistic: primary.statistic,
    statisticLabel: 'F',
    df: [primary.df1, primary.df2],
    p: primary.p,
    significant: primary.p < SIGMA,
    effect: { label: 'Partial eta squared', value: primary.effect },
    summary: `${aLevels.length} × ${bLevels.length} design · n = ${points.length} · strongest term ${primary.label} · ${
      primary.p < SIGMA ? 'significant at 5%' : 'not significant at 5%'
    }`,
    notes,
    n: points.length,
    terms,
  };
}

// ---------- chi-square ----------

export function chiSquareGoodnessOfFit(counts: { label: string; count: number }[]): TestOutcome {
  const usable = counts.filter((entry) => Number.isFinite(entry.count) && entry.count >= 0);
  if (usable.length < 2) throw new Error('A goodness-of-fit test needs at least two categories.');
  const total = usable.reduce((sum, entry) => sum + entry.count, 0);
  if (total <= 0) throw new Error('A goodness-of-fit test needs at least one observation.');
  const expected = total / usable.length;
  if (expected <= 0) throw new Error('A goodness-of-fit test needs a positive expected count.');
  let chiSquare = 0;
  for (const entry of usable) chiSquare += (entry.count - expected) ** 2 / expected;
  const df = usable.length - 1;
  const p = chiSquareUpperTail(chiSquare, df);
  const notes: string[] = [];
  if (expected < 5) {
    notes.push('The expected count is below 5 in every category, so the chi-square approximation may be unreliable.');
  }
  const smallest = Math.min(...usable.map((entry) => entry.count));
  if (smallest < 5) notes.push('At least one observed count is below 5; interpret the p-value cautiously.');
  return {
    test: 'Chi-square goodness-of-fit (equal expected counts)',
    statistic: chiSquare,
    statisticLabel: 'χ²',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: "Cohen's w", value: Math.sqrt(chiSquare / total) },
    summary: `${usable.length} categories · expected ${format(expected)} each · n = ${total} · ${verdict(
      p
    )} (${pPhrase(p)})`,
    notes,
    n: total,
  };
}

export function chiSquareIndependence(table: Contingency): TestOutcome {
  const rowTotals = table.matrix.map((row) => row.reduce((sum, value) => sum + value, 0));
  const columnTotals = table.columns.map((_, column) =>
    table.matrix.reduce((sum, row) => sum + row[column], 0)
  );
  const total = rowTotals.reduce((sum, value) => sum + value, 0);
  if (total <= 0) throw new Error('Tests of independence need rows with both categories filled in.');
  const activeRows = table.matrix.filter((_, index) => rowTotals[index] > 0);
  const activeColumns = table.columns.filter((_, index) => columnTotals[index] > 0);
  if (activeRows.length < 2 || activeColumns.length < 2) {
    throw new Error('Tests of independence need at least two non-empty categories in each column.');
  }
  let chiSquare = 0;
  let smallExpected = 0;
  let cells = 0;
  for (let row = 0; row < table.matrix.length; row++) {
    if (!rowTotals[row]) continue;
    for (let column = 0; column < table.columns.length; column++) {
      if (!columnTotals[column]) continue;
      const expected = (rowTotals[row] * columnTotals[column]) / total;
      const observed = table.matrix[row][column];
      chiSquare += (observed - expected) ** 2 / expected;
      if (expected < 5) smallExpected++;
      cells++;
    }
  }
  const df = (activeRows.length - 1) * (activeColumns.length - 1);
  const p = chiSquareUpperTail(chiSquare, df);
  const smallestDimension = Math.min(activeRows.length - 1, activeColumns.length - 1);
  const notes: string[] = [];
  if (smallExpected) {
    notes.push(
      `${smallExpected} of ${cells} expected counts are below 5; the chi-square approximation may be unreliable.`
    );
  }
  return {
    test: 'Chi-square test of independence',
    statistic: chiSquare,
    statisticLabel: 'χ²',
    df,
    p,
    significant: p < SIGMA,
    effect: {
      label: "Cramér's V",
      value: smallestDimension > 0 ? Math.sqrt(chiSquare / (total * smallestDimension)) : 0,
    },
    summary: `${activeRows.length} × ${activeColumns.length} table · n = ${total} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n: total,
  };
}

// ---------- non-parametric tests ----------

/** Exact Mann-Whitney null distribution by counting rank subsets. */
function mannWhitneyExactP(n1: number, n2: number, u: number): number {
  const total = n1 + n2;
  const maxSum = (n1 * (2 * total - n1 + 1)) / 2;
  const dp: number[][] = Array.from({ length: n1 + 1 }, () => new Array(maxSum + 1).fill(0));
  dp[0][0] = 1;
  for (let rank = 1; rank <= total; rank++) {
    for (let count = Math.min(rank, n1); count >= 1; count--) {
      for (let sum = maxSum; sum >= rank; sum--) {
        if (dp[count - 1][sum - rank]) dp[count][sum] += dp[count - 1][sum - rank];
      }
    }
  }
  let ways = 0;
  for (let sum = 0; sum <= maxSum; sum++) ways += dp[n1][sum];
  const rankSum = u + (n1 * (n1 + 1)) / 2;
  let cumulative = 0;
  for (let sum = 0; sum <= rankSum; sum++) cumulative += dp[n1][sum];
  return Math.min(1, (2 * cumulative) / (ways || 1));
}

export function mannWhitney(first: number[], second: number[]): TestOutcome {
  const a = requireSample(first, 1, 'A Mann-Whitney U test (first group)');
  const b = requireSample(second, 1, 'A Mann-Whitney U test (second group)');
  const n1 = a.length;
  const n2 = b.length;
  const combined = [...a, ...b];
  const { ranks, ties } = rank(combined);
  const rankSum1 = ranks.slice(0, n1).reduce((sum, value) => sum + value, 0);
  const u1 = rankSum1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const u = Math.min(u1, u2);
  let p: number;
  let method: string;
  if (!ties.length && n1 * n2 <= 100) {
    p = mannWhitneyExactP(n1, n2, u);
    method = 'exact';
  } else {
    const meanU = (n1 * n2) / 2;
    const total = n1 + n2;
    const tieFactor = 1 - tieCorrection(ties) / (total ** 3 - total || 1);
    const sdU = Math.sqrt(((n1 * n2) / 12) * (total + 1) * tieFactor);
    const z = sdU === 0 ? 0 : (u - meanU + 0.5) / sdU;
    p = normalTwoSidedP(z);
    method = 'normal approximation with tie and continuity correction';
  }
  const notes: string[] = [`Two-sided p from the ${method}.`];
  if (ties.length) notes.push('Tied values share average ranks.');
  return {
    test: 'Mann-Whitney U test',
    statistic: u,
    statisticLabel: 'U',
    df: [n1, n2],
    dfLabel: 'n₁, n₂',
    p,
    significant: p < SIGMA,
    effect: { label: 'P(first > second)', value: u1 / (n1 * n2) },
    summary: `U = ${format(u, 0)} (U₁ ${format(u1, 0)}, U₂ ${format(u2, 0)}) · median ${format(
      medianOf(a)
    )} vs ${format(medianOf(b))} · n = ${n1} + ${n2} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n: n1 + n2,
  };
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function wilcoxonSignedRank(before: number[], after: number[]): TestOutcome {
  if (before.length !== after.length) throw new Error('A Wilcoxon signed-rank test needs two equally long columns.');
  const differences: number[] = [];
  for (let index = 0; index < before.length; index++) {
    if (Number.isFinite(before[index]) && Number.isFinite(after[index])) differences.push(before[index] - after[index]);
  }
  const nonZero = differences.filter((difference) => difference !== 0);
  const zeros = differences.length - nonZero.length;
  if (!nonZero.length) throw new Error('A Wilcoxon signed-rank test needs at least one non-zero difference.');
  const { ranks, ties } = rank(nonZero.map(Math.abs));
  let wPlus = 0;
  let wMinus = 0;
  nonZero.forEach((difference, index) => {
    if (difference > 0) wPlus += ranks[index];
    else wMinus += ranks[index];
  });
  const w = Math.min(wPlus, wMinus);
  const n = nonZero.length;
  let p: number;
  let method: string;
  if (!ties.length && n <= 20) {
    const maxSum = (n * (n + 1)) / 2;
    const counts = new Array(maxSum + 1).fill(0);
    counts[0] = 1;
    for (let size = 1; size <= n; size++) {
      for (let sum = maxSum; sum >= size; sum--) counts[sum] += counts[sum - size];
    }
    let cumulative = 0;
    for (let sum = 0; sum <= w; sum++) cumulative += counts[sum];
    p = Math.min(1, (2 * cumulative) / 2 ** n);
    method = 'exact';
  } else {
    const meanW = (n * (n + 1)) / 4;
    const sdW = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieCorrection(ties) / 48);
    const z = sdW === 0 ? 0 : (wPlus - meanW - 0.5 * Math.sign(wPlus - meanW)) / sdW;
    p = normalTwoSidedP(z);
    method = 'normal approximation with tie and continuity correction';
  }
  const notes = [`Two-sided p from the ${method}.`];
  if (zeros) notes.push(`${zeros} zero difference${zeros === 1 ? '' : 's'} dropped from the ranking.`);
  if (ties.length) notes.push('Tied absolute differences share average ranks.');
  const totalRank = (n * (n + 1)) / 2;
  return {
    test: 'Wilcoxon signed-rank test',
    statistic: w,
    statisticLabel: 'W',
    df: n,
    dfLabel: 'n',
    p,
    significant: p < SIGMA,
    effect: { label: 'Rank-biserial r', value: totalRank === 0 ? 0 : (wPlus - wMinus) / totalRank },
    summary: `W⁺ ${format(wPlus, 0)} · W⁻ ${format(wMinus, 0)} · ${n} non-zero pairs${
      zeros ? ` (${zeros} zero)` : ''
    } · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n: differences.length,
  };
}

export function kruskalWallis(groups: Group[]): TestOutcome {
  const usable = groups
    .map((group) => ({ name: group.name, values: clean(group.values) }))
    .filter((group) => group.values.length > 0);
  if (usable.length < 2) throw new Error('A Kruskal-Wallis test needs at least two non-empty groups.');
  if (usable.length > 30) {
    throw new Error(`A Kruskal-Wallis test needs a factor with at most 30 groups; this column has ${usable.length}. Pick a coarser column.`);
  }
  const n = usable.reduce((total, group) => total + group.values.length, 0);
  const combined = usable.flatMap((group) => group.values);
  const { ranks, ties } = rank(combined);
  let offset = 0;
  let sum = 0;
  for (const group of usable) {
    const groupRanks = ranks.slice(offset, offset + group.values.length);
    offset += group.values.length;
    const rankSum = groupRanks.reduce((total, value) => total + value, 0);
    sum += rankSum ** 2 / group.values.length;
  }
  let h = (12 / (n * (n + 1))) * sum - 3 * (n + 1);
  const correction = 1 - tieCorrection(ties) / (n ** 3 - n || 1);
  if (correction > 0) h /= correction;
  const df = usable.length - 1;
  const p = chiSquareUpperTail(h, df);
  const notes = ['Chi-square approximation; tied values share average ranks and the statistic is tie-corrected.'];
  return {
    test: 'Kruskal-Wallis H test',
    statistic: h,
    statisticLabel: 'H',
    df,
    p,
    significant: p < SIGMA,
    effect: {
      label: 'Epsilon squared',
      value: Math.max(0, n > usable.length ? (h - usable.length + 1) / (n - usable.length) : 0),
    },
    summary: `Group medians ${usable
      .slice(0, 8)
      .map((group) => `${group.name} ${format(medianOf(group.values))}`)
      .join(' · ')}${usable.length > 8 ? ` · … ${usable.length - 8} more groups` : ''} · n = ${n} · ${verdict(p)} (${pPhrase(p)})`,
    notes,
    n,
  };
}

export function friedman(blocks: number[][]): TestOutcome {
  if (!blocks.length) throw new Error('A Friedman test needs complete rows across the treatment columns.');
  const k = blocks[0].length;
  if (k < 3) throw new Error('A Friedman test needs at least three treatment columns.');
  if (blocks.some((block) => block.length !== k || block.some((value) => !Number.isFinite(value)))) {
    throw new Error('A Friedman test needs every row to have a value in every treatment column.');
  }
  const n = blocks.length;
  if (n < 2) throw new Error('A Friedman test needs at least two complete rows.');
  const rankSums = new Array(k).fill(0);
  let tieTotal = 0;
  for (const block of blocks) {
    const { ranks, ties } = rank(block);
    ranks.forEach((value, index) => (rankSums[index] += value));
    tieTotal += tieCorrection(ties);
  }
  let chiSquare = (12 / (n * k * (k + 1))) * rankSums.reduce((sum, value) => sum + value ** 2, 0) - 3 * n * (k + 1);
  const correction = 1 - tieTotal / (n * (k ** 3 - k));
  if (correction > 0) chiSquare /= correction;
  const df = k - 1;
  const p = chiSquareUpperTail(chiSquare, df);
  return {
    test: 'Friedman test',
    statistic: chiSquare,
    statisticLabel: 'χ²',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: "Kendall's W", value: n * (k - 1) === 0 ? 0 : chiSquare / (n * (k - 1)) },
    summary: `${n} complete blocks × ${k} treatments · mean ranks ${rankSums
      .map((value) => format(value / n))
      .join(', ')} · ${verdict(p)} (${pPhrase(p)})`,
    notes: ['Chi-square approximation with a tie correction; each row is one block.'],
    n,
  };
}

// ---------- normality ----------

export function jarqueBera(values: number[]): TestOutcome {
  const usable = requireSample(values, 4, 'The Jarque-Bera test');
  const n = usable.length;
  const s = skewness(usable);
  const k = kurtosis(usable);
  const statistic = (n / 6) * (s ** 2 + k ** 2 / 4);
  const p = chiSquareUpperTail(statistic, 2);
  return {
    test: 'Jarque-Bera normality test',
    statistic,
    statisticLabel: 'JB',
    df: 2,
    p,
    significant: p < SIGMA,
    effect: { label: 'Skewness', value: s },
    summary: `Skewness ${format(s, 3)} · excess kurtosis ${format(k, 3)} · n = ${n} · ${
      p < SIGMA ? 'departs from normality' : 'no significant departure'
    } (${pPhrase(p)})`,
    notes: [
      'Asymptotic test based on skewness and kurtosis; with small samples it has little power and is sensitive to a single outlier.',
      `Excess kurtosis is reported relative to a normal distribution (0).`,
    ],
    n,
  };
}

const ADJUSTED_LIMITS = [0.2, 0.34, 0.6];

export function andersonDarling(values: number[]): TestOutcome {
  const usable = requireSample(values, 8, 'The Anderson-Darling test');
  const n = usable.length;
  const avg = mean(usable);
  const sd = stdDev(usable);
  if (sd === 0) throw new Error('The Anderson-Darling test needs a sample with variation.');
  const sorted = [...usable].sort((a, b) => a - b);
  let sum = 0;
  const eps = 1e-12;
  for (let index = 0; index < n; index++) {
    const lower = Math.min(1 - eps, Math.max(eps, normalCdf((sorted[index] - avg) / sd)));
    const upper = Math.min(1 - eps, Math.max(eps, normalCdf((sorted[n - 1 - index] - avg) / sd)));
    sum += (2 * index + 1) * (Math.log(lower) + Math.log(1 - upper));
  }
  const statistic = -n - sum / n;
  const adjusted = statistic * (1 + 0.75 / n + 2.25 / n ** 2);
  let p: number;
  if (adjusted < ADJUSTED_LIMITS[0]) {
    p = 1 - Math.exp(-13.436 + 101.14 * adjusted - 223.73 * adjusted ** 2);
  } else if (adjusted < ADJUSTED_LIMITS[1]) {
    p = 1 - Math.exp(-8.318 + 42.796 * adjusted - 59.938 * adjusted ** 2);
  } else if (adjusted < ADJUSTED_LIMITS[2]) {
    p = Math.exp(0.9177 - 4.279 * adjusted - 1.38 * adjusted ** 2);
  } else {
    p = Math.exp(1.2937 - 5.709 * adjusted + 0.0186 * adjusted ** 2);
  }
  p = Math.min(1, Math.max(0, p));
  return {
    test: 'Anderson-Darling normality test',
    statistic,
    statisticLabel: 'A²',
    df: n,
    dfLabel: 'n',
    p,
    significant: p < SIGMA,
    summary: `A² ${format(statistic, 3)} (adjusted ${format(adjusted, 3)}) · mean ${format(avg)} · sd ${format(
      sd
    )} · n = ${n} · ${p < SIGMA ? 'departs from normality' : 'no significant departure'} (${pPhrase(p)})`,
    notes: [
      'Mean and standard deviation are estimated from the sample; the p-value uses the D’Agostino–Stephens approximation.',
      'The approximation is intended for n ≥ 8 and gives more weight to the tails than a chi-square normality test.',
    ],
    n,
  };
}

// ---------- variance homogeneity ----------

export function levene(groups: Group[], center: 'mean' | 'median' = 'median'): TestOutcome {
  const usable = groups
    .map((group) => ({ name: group.name, values: clean(group.values) }))
    .filter((group) => group.values.length >= 2);
  if (usable.length < 2) throw new Error('Levene’s test needs at least two groups with two or more values.');
  if (usable.length > 30) {
    throw new Error(`Levene’s test needs a factor with at most 30 groups; this column has ${usable.length}. Pick a coarser column.`);
  }
  const transformed = usable.map((group) => ({
    name: group.name,
    values: group.values.map((value) => Math.abs(value - (center === 'median' ? medianOf(group.values) : mean(group.values)))),
  }));
  const n = transformed.reduce((total, group) => total + group.values.length, 0);
  const k = transformed.length;
  const grand = mean(transformed.flatMap((group) => group.values));
  let ssBetween = 0;
  let ssWithin = 0;
  for (const group of transformed) {
    const groupMean = mean(group.values);
    ssBetween += group.values.length * (groupMean - grand) ** 2;
    ssWithin += group.values.reduce((total, value) => total + (value - groupMean) ** 2, 0);
  }
  const df1 = k - 1;
  const df2 = n - k;
  const w = ssWithin === 0 ? (ssBetween > 0 ? Infinity : 0) : ((n - k) / (k - 1)) * (ssBetween / ssWithin);
  const p = fUpperTail(w, df1, df2);
  return {
    test: center === 'median' ? 'Levene’s test (Brown-Forsythe, medians)' : 'Levene’s test (means)',
    statistic: w,
    statisticLabel: 'W',
    df: [df1, df2],
    p,
    significant: p < SIGMA,
    summary: `Spread comparison across ${k} groups · n = ${n} · ${
      p < SIGMA ? 'variances differ' : 'no significant variance difference'
    } (${pPhrase(p)})`,
    notes: [
      center === 'median'
        ? 'Centring on the group medians makes the test robust to skew and outliers.'
        : 'Centring on the group means is the classic Levene test and is more sensitive to outliers.',
      'A significant result means the equal-variance assumption is questionable, not that the means differ.',
    ],
    n,
  };
}

export function varianceFTest(first: number[], second: number[]): TestOutcome {
  const a = requireSample(first, 2, 'The two-sample variance F-test (first group)');
  const b = requireSample(second, 2, 'The two-sample variance F-test (second group)');
  const varA = variance(a);
  const varB = variance(b);
  if (varB === 0 && varA === 0) throw new Error('Both samples are constant; their variance ratio is undefined.');
  const f = varB === 0 ? Infinity : varA / varB;
  const df1 = a.length - 1;
  const df2 = b.length - 1;
  const upper = fUpperTail(f, df1, df2);
  const lower = fUpperTail(1 / f, df2, df1);
  const p = Math.min(1, 2 * Math.min(upper, lower));
  return {
    test: 'Two-sample variance F-test',
    statistic: f,
    statisticLabel: 'F',
    df: [df1, df2],
    p,
    significant: p < SIGMA,
    effect: { label: 'Variance ratio', value: f },
    summary: `Variance ${format(varA)} vs ${format(varB)} · n = ${a.length} + ${b.length} · ${
      p < SIGMA ? 'variances differ' : 'no significant variance difference'
    } (${pPhrase(p)})`,
    notes: [
      'Two-sided F-test. It assumes normal populations and is very sensitive to departures from normality; prefer Levene’s test for skewed data.',
    ],
    n: a.length + b.length,
  };
}

// ---------- MANOVA ----------

export type ManovaGroup = { name: string; vectors: number[][] };

function determinant(matrix: number[][]): number {
  const size = matrix.length;
  const a = matrix.map((row) => [...row]);
  let det = 1;
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    }
    if (Math.abs(a[pivot][column]) < 1e-12) return 0;
    if (pivot !== column) {
      [a[pivot], a[column]] = [a[column], a[pivot]];
      det = -det;
    }
    det *= a[column][column];
    for (let row = column + 1; row < size; row++) {
      const factor = a[row][column] / a[column][column];
      for (let index = column; index < size; index++) a[row][index] -= factor * a[column][index];
    }
  }
  return det;
}

export function oneWayManova(groups: ManovaGroup[]): TestOutcome {
  const usable = groups
    .map((group) => ({ name: group.name, vectors: group.vectors.filter((vector) => vector.every(Number.isFinite)) }))
    .filter((group) => group.vectors.length > 0);
  if (usable.length < 2) throw new Error('A MANOVA needs at least two non-empty groups.');
  if (usable.length > 20) {
    throw new Error(`A MANOVA needs a factor with at most 20 groups; this column has ${usable.length}. Pick a coarser column.`);
  }
  const dimensions = usable[0].vectors[0].length;
  if (dimensions < 2) throw new Error('A MANOVA needs at least two dependent variables.');
  if (usable.some((group) => group.vectors.some((vector) => vector.length !== dimensions))) {
    throw new Error('Every row must have a value for every dependent variable.');
  }
  const k = usable.length;
  const n = usable.reduce((total, group) => total + group.vectors.length, 0);
  if (n - k < dimensions) {
    throw new Error(
      `A MANOVA with ${dimensions} dependent variables and ${k} groups needs more rows; ${n} available.`
    );
  }
  const grand = new Array(dimensions).fill(0);
  for (const group of usable) for (const vector of group.vectors) vector.forEach((value, index) => (grand[index] += value));
  for (let index = 0; index < dimensions; index++) grand[index] /= n;
  const hypothesis = Array.from({ length: dimensions }, () => new Array(dimensions).fill(0));
  const error = Array.from({ length: dimensions }, () => new Array(dimensions).fill(0));
  for (const group of usable) {
    const groupMean = new Array(dimensions).fill(0);
    for (const vector of group.vectors) vector.forEach((value, index) => (groupMean[index] += value));
    for (let index = 0; index < dimensions; index++) groupMean[index] /= group.vectors.length;
    const delta = groupMean.map((value, index) => value - grand[index]);
    for (let row = 0; row < dimensions; row++) {
      for (let column = 0; column < dimensions; column++) {
        hypothesis[row][column] += group.vectors.length * delta[row] * delta[column];
      }
    }
    for (const vector of group.vectors) {
      const residual = vector.map((value, index) => value - groupMean[index]);
      for (let row = 0; row < dimensions; row++) {
        for (let column = 0; column < dimensions; column++) {
          error[row][column] += residual[row] * residual[column];
        }
      }
    }
  }
  const totalMatrix = error.map((row, index) => row.map((value, column) => value + hypothesis[index][column]));
  const errorDet = determinant(error);
  const totalDet = determinant(totalMatrix);
  const lambda = totalDet === 0 ? 0 : Math.min(1, Math.max(0, errorDet / totalDet));
  const df = dimensions * (k - 1);
  const scale = n - 1 - (dimensions + k) / 2;
  const chiSquare = scale > 0 ? -scale * Math.log(Math.max(lambda, 1e-300)) : Number.POSITIVE_INFINITY;
  const p = chiSquareUpperTail(chiSquare, df);
  const notes = [
    'Wilks’ Λ with Bartlett’s large-sample chi-square approximation (not Rao’s F).',
    'Each row must be complete across the dependent variables; incomplete rows are ignored before the test.',
    'A significant result means the group centroids differ somewhere; follow up with univariate tests.',
  ];
  if (scale <= 0) notes.push('The sample is too small for the Bartlett approximation; treat the p-value as indicative only.');
  return {
    test: 'One-way MANOVA (Wilks’ Λ)',
    statistic: lambda,
    statisticLabel: 'Λ',
    df,
    p,
    significant: p < SIGMA,
    effect: { label: 'Partial eta squared', value: 1 - lambda },
    summary: `${k} groups × ${dimensions} dependent variables · n = ${n} · Wilks’ Λ ${format(lambda, 3)} · ${
      p < SIGMA ? 'group centroids differ' : 'no significant centroid difference'
    } (${pPhrase(p)})`,
    notes,
    n,
  };
}

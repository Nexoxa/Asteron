import type { Column, Row } from './types';
import { pearson } from './stats';

/**
 * Column and dataset profiling.
 *
 * These helpers power the Data panel: per-column type, missing values,
 * distinct counts, spread, outliers, most frequent values and the strongest
 * linear relationship to another numeric column. Everything is pure so the
 * numbers can be asserted in tests and reused by other surfaces.
 */

export type ValueCount = { value: string; count: number; pct: number };

export type ColumnProfile = {
  name: string;
  type: Column['type'];
  calculated: boolean;
  formula?: string;
  count: number;
  missing: number;
  missingPct: number;
  unique: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  q1?: number;
  q3?: number;
  outliers: number;
  rangeLabel: string;
  topValues: ValueCount[];
  strongest?: { column: string; r: number } | null;
};

function finiteNumbers(rows: Row[], name: string): number[] {
  const values: number[] = [];
  for (const row of rows) {
    const raw = row[name];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (Number.isFinite(value)) values.push(value);
  }
  return values;
}

function isMissing(raw: unknown): boolean {
  if (raw === null || raw === undefined || raw === '') return true;
  return typeof raw === 'number' && !Number.isFinite(raw);
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const index = ((sorted.length - 1) * Math.max(0, Math.min(100, p))) / 100;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  const weight = index - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function compact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return String(Math.round(value * 100) / 100);
}

export function profileColumn(rows: Row[], column: Column, numericPeers: Column[] = []): ColumnProfile {
  let missing = 0;
  let count = 0;
  const distinct = new Map<string, number>();
  const numbers = column.type === 'number' ? finiteNumbers(rows, column.name) : [];

  for (const row of rows) {
    const raw = row[column.name];
    if (isMissing(raw)) {
      missing++;
      continue;
    }
    count++;
    const key = String(raw);
    distinct.set(key, (distinct.get(key) ?? 0) + 1);
  }

  const topValues: ValueCount[] = Array.from(distinct.entries())
    .map(([value, valueCount]) => ({ value, count: valueCount, pct: count ? (valueCount / count) * 100 : 0 }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, 5);

  const sorted = [...numbers].sort((a, b) => a - b);
  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  const iqr = q3 - q1;
  let outliers = 0;
  if (column.type === 'number' && sorted.length >= 4) {
    const low = q1 - 1.5 * iqr;
    const high = q3 + 1.5 * iqr;
    for (const value of sorted) if (value < low || value > high) outliers++;
  }

  let rangeLabel = '—';
  if (column.type === 'number' && sorted.length) {
    rangeLabel = `${compact(sorted[0])} – ${compact(sorted[sorted.length - 1])}`;
  } else if (column.type === 'date' && distinct.size) {
    const dates = Array.from(distinct.keys()).sort();
    rangeLabel = `${dates[0].slice(0, 10)} – ${dates[dates.length - 1].slice(0, 10)}`;
  } else if (distinct.size) {
    rangeLabel = `${distinct.size.toLocaleString()} distinct`;
  }

  let strongest: ColumnProfile['strongest'] = null;
  if (column.type === 'number' && sorted.length > 1) {
    for (const peer of numericPeers) {
      if (peer.name === column.name || peer.type !== 'number') continue;
      const r = pearson(
        rows.map((row) => (isMissing(row[column.name]) ? null : Number(row[column.name]))),
        rows.map((row) => (isMissing(row[peer.name]) ? null : Number(row[peer.name])))
      );
      if (r === null || !Number.isFinite(r)) continue;
      if (!strongest || Math.abs(r) > Math.abs(strongest.r)) strongest = { column: peer.name, r };
    }
  }

  return {
    name: column.name,
    type: column.type,
    calculated: Boolean(column.calculated),
    formula: column.formula,
    count,
    missing,
    missingPct: rows.length ? (missing / rows.length) * 100 : 0,
    unique: distinct.size,
    min: sorted.length ? sorted[0] : undefined,
    max: sorted.length ? sorted[sorted.length - 1] : undefined,
    mean: sorted.length ? numbers.reduce((total, value) => total + value, 0) / sorted.length : undefined,
    median: sorted.length ? percentile(sorted, 50) : undefined,
    q1: sorted.length ? q1 : undefined,
    q3: sorted.length ? q3 : undefined,
    outliers,
    rangeLabel,
    topValues,
    strongest,
  };
}

export type MissingOverview = {
  incompleteRows: number;
  completeRows: number;
  columns: { name: string; missing: number; pct: number }[];
};

/** Rows with at least one empty cell, and the columns that contribute them. */
export function missingOverview(rows: Row[], columns: Column[]): MissingOverview {
  let incompleteRows = 0;
  const counts = columns.map((column) => ({ name: column.name, missing: 0, pct: 0 }));
  for (const row of rows) {
    let incomplete = false;
    columns.forEach((column, index) => {
      if (isMissing(row[column.name])) {
        counts[index].missing++;
        incomplete = true;
      }
    });
    if (incomplete) incompleteRows++;
  }
  return {
    incompleteRows,
    completeRows: rows.length - incompleteRows,
    columns: counts
      .filter((entry) => entry.missing > 0)
      .map((entry) => ({ ...entry, pct: rows.length ? (entry.missing / rows.length) * 100 : 0 }))
      .sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name)),
  };
}

export type DateCadence = {
  distinct: number;
  medianDays: number | null;
  maxGapDays: number | null;
  irregular: number;
};

/**
 * Interval profile for a date column: distinct dates, the median interval in
 * days, the largest gap and how many intervals exceed 1.5× the median. Used to
 * call out irregular time series before they are charted.
 */
export function dateCadence(rows: Row[], name: string): DateCadence {
  const times = new Set<number>();
  for (const row of rows) {
    const raw = row[name];
    if (raw === null || raw === undefined || raw === '') continue;
    const time = Date.parse(`${String(raw).slice(0, 10)}T00:00:00Z`);
    if (Number.isFinite(time)) times.add(time);
  }
  const sorted = Array.from(times).sort((a, b) => a - b);
  if (sorted.length < 2) return { distinct: sorted.length, medianDays: null, maxGapDays: null, irregular: 0 };
  const gaps = sorted.slice(1).map((time, index) => (time - sorted[index]) / 86_400_000);
  const medianDays = percentile([...gaps].sort((a, b) => a - b), 50);
  return {
    distinct: sorted.length,
    medianDays,
    maxGapDays: Math.max(...gaps),
    irregular: gaps.filter((gap) => gap > medianDays * 1.5 && gap > 1).length,
  };
}

/** Rows whose values are exact repeats of an earlier row, across `columns`. */
export function duplicateRowCount(rows: Row[], columns: Column[]): number {
  const seen = new Set<string>();
  let duplicates = 0;
  for (const row of rows) {
    const key = columns.map((column) => String(row[column.name] ?? '')).join('\u0001');
    if (seen.has(key)) duplicates++;
    else seen.add(key);
  }
  return duplicates;
}

export type Quality = {
  score: number;
  completeness: number;
  duplicates: number;
  duplicatePct: number;
  cells: number;
  missingCells: number;
  issues: string[];
};

/**
 * A compact data-quality summary: completeness carries 60% of the score and
 * freedom from duplicate records 40%. Issues are plain-language, only emitted
 * when a threshold is crossed so an empty list means "nothing stands out".
 */
export function datasetQuality(rows: Row[], columns: Column[]): Quality {
  const cells = rows.length * columns.length;
  let missingCells = 0;
  for (const row of rows) {
    for (const column of columns) if (isMissing(row[column.name])) missingCells++;
  }
  const completeness = cells ? ((cells - missingCells) / cells) * 100 : 100;
  const duplicates = duplicateRowCount(rows, columns);
  const duplicatePct = rows.length ? (duplicates / rows.length) * 100 : 0;
  const score = Math.round(completeness * 0.6 + (100 - duplicatePct) * 0.4);
  const issues: string[] = [];
  if (completeness < 99.5) issues.push(`${missingCells.toLocaleString()} empty cells (${(100 - completeness).toFixed(1)}%)`);
  if (duplicates) issues.push(`${duplicates.toLocaleString()} duplicate rows (${duplicatePct.toFixed(1)}%)`);
  return { score, completeness, duplicates, duplicatePct, cells, missingCells, issues };
}

import type { Column, Row } from './types';
import { mean, median, stdDev } from './stats';
import { oneWayAnova, type Group } from './tests';

/**
 * Process engineering: parameter profiles, group comparisons, operating
 * conditions, deviation and shift detection, and an observed operating window
 * for optimisation.
 *
 * Everything is computed locally on the current scope. The optimisation window
 * is an observed association, not a designed experiment; no DCS, historian or
 * OPC-UA server is called and no row leaves the workspace.
 */

export type ParameterKind = 'temperature' | 'pressure' | 'flow' | 'speed' | 'other';

export function parameterKind(name: string): ParameterKind {
  if (/temp/i.test(name)) return 'temperature';
  if (/press/i.test(name)) return 'pressure';
  if (/flow|throughput|rate/i.test(name)) return 'flow';
  if (/speed|rpm|velocity/i.test(name)) return 'speed';
  return 'other';
}

export type ParameterProfile = {
  name: string;
  kind: ParameterKind;
  count: number;
  missing: number;
  mean: number | null;
  median: number | null;
  sd: number | null;
  cv: number | null;
  min: number | null;
  max: number | null;
  p05: number | null;
  p95: number | null;
  drift: number | null;
  autocorrelation: number | null;
  deviations: number;
};

function numericSeries(rows: Row[], column: string): { index: number; value: number }[] {
  const out: { index: number; value: number }[] = [];
  rows.forEach((row, index) => {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') return;
    const value = Number(raw);
    if (Number.isFinite(value)) out.push({ index, value });
  });
  return out;
}

function quantile(values: number[], fraction: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

function robustDeviationCount(values: number[], threshold = 3.2): number {
  if (values.length < 5) return 0;
  const center = median(values);
  const mad = median(values.map((value) => Math.abs(value - center)));
  const scale = mad * 1.4826;
  if (!(scale > 1e-9)) return 0;
  return values.filter((value) => Math.abs((value - center) / scale) > threshold).length;
}

/** Profile of every numeric parameter: spread, shape, drift and outliers. */
export function processProfiles(rows: Row[], columns: Column[]): ParameterProfile[] {
  return columns
    .filter((column) => column.type === 'number')
    .map((column) => {
      const series = numericSeries(rows, column.name);
      const values = series.map((entry) => entry.value);
      const count = values.length;
      const average = count ? mean(values) : null;
      const sd = count > 1 ? stdDev(values) : null;
      const p05 = quantile(values, 0.05);
      const p95 = quantile(values, 0.95);
      let drift: number | null = null;
      if (count >= 3) {
        const n = count;
        const meanX = series.reduce((total, entry) => total + entry.index, 0) / n;
        const meanY = values.reduce((total, value) => total + value, 0) / n;
        let numerator = 0;
        let denominator = 0;
        series.forEach((entry) => {
          numerator += (entry.index - meanX) * (entry.value - meanY);
          denominator += (entry.index - meanX) ** 2;
        });
        drift = denominator > 0 ? (numerator / denominator) * (n - 1) : null;
      }
      let autocorrelation: number | null = null;
      const pairs: [number, number][] = [];
      for (let index = 1; index < series.length; index++) {
        if (series[index].index === series[index - 1].index + 1) {
          pairs.push([series[index - 1].value, series[index].value]);
        }
      }
      if (pairs.length >= 3) {
        const xs = pairs.map((pair) => pair[0]);
        const ys = pairs.map((pair) => pair[1]);
        const mx = mean(xs);
        const my = mean(ys);
        let numerator = 0;
        let dx = 0;
        let dy = 0;
        pairs.forEach((pair) => {
          numerator += (pair[0] - mx) * (pair[1] - my);
          dx += (pair[0] - mx) ** 2;
          dy += (pair[1] - my) ** 2;
        });
        autocorrelation = dx > 0 && dy > 0 ? numerator / Math.sqrt(dx * dy) : null;
      }
      return {
        name: column.name,
        kind: parameterKind(column.name),
        count,
        missing: rows.length - count,
        mean: average,
        median: count ? median(values) : null,
        sd,
        cv: average !== null && Math.abs(average) > 1e-9 && sd !== null ? sd / Math.abs(average) : null,
        min: count ? Math.min(...values) : null,
        max: count ? Math.max(...values) : null,
        p05,
        p95,
        drift,
        autocorrelation,
        deviations: robustDeviationCount(values),
      };
    });
}

export type GroupSummary = {
  name: string;
  count: number;
  mean: number;
  sd: number | null;
  delta: number | null;
  z: number | null;
};

export type ParameterComparison = {
  parameter: string;
  groupColumn: string;
  groups: GroupSummary[];
  overallMean: number;
  overallSd: number | null;
  spread: number | null;
  anova: { f: number; p: number; etaSquared: number; significant: boolean } | null;
};

function groupValues(rows: Row[], parameter: string, groupColumn: string): Map<string, number[]> {
  const buckets = new Map<string, number[]>();
  for (const row of rows) {
    const raw = row[parameter];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    const group = String(row[groupColumn] ?? '').trim() || '(blank)';
    const bucket = buckets.get(group);
    if (bucket) bucket.push(value);
    else buckets.set(group, [value]);
  }
  return buckets;
}

/** Mean, spread and standardised offset per group for one parameter. */
export function compareParameterByGroup(rows: Row[], parameter: string, groupColumn: string): ParameterComparison | null {
  if (!parameter || !groupColumn) return null;
  const buckets = groupValues(rows, parameter, groupColumn);
  if (buckets.size < 2) return null;
  const all = Array.from(buckets.values()).flat();
  if (!all.length) return null;
  const overallMean = mean(all);
  const overallSd = all.length > 1 ? stdDev(all) : null;
  const groups: GroupSummary[] = Array.from(buckets.entries())
    .map(([name, values]) => {
      const groupMean = mean(values);
      const delta = groupMean - overallMean;
      return {
        name,
        count: values.length,
        mean: groupMean,
        sd: values.length > 1 ? stdDev(values) : null,
        delta,
        z: overallSd && overallSd > 0 ? delta / overallSd : null,
      };
    })
    .sort((a, b) => b.mean - a.mean || a.name.localeCompare(b.name));
  let anova: ParameterComparison['anova'] = null;
  try {
    const outcome = oneWayAnova(
      Array.from(buckets.entries()).map(([name, values]): Group => ({ name, values }))
    );
    anova = {
      f: outcome.statistic,
      p: outcome.p,
      etaSquared: outcome.effect.value,
      significant: outcome.significant,
    };
  } catch {
    anova = null;
  }
  const means = groups.map((group) => group.mean);
  return {
    parameter,
    groupColumn,
    groups,
    overallMean,
    overallSd,
    spread: means.length ? Math.max(...means) - Math.min(...means) : null,
    anova,
  };
}

export type OperatingConditionCell = {
  group: string;
  parameter: string;
  mean: number;
  z: number | null;
  direction: 'high' | 'low' | 'typical';
};

export type OperatingConditionMatrix = {
  groups: string[];
  parameters: string[];
  cells: OperatingConditionCell[];
};

/** Group-by-parameter matrix of standardised operating offsets. */
export function operatingConditions(
  rows: Row[],
  parameters: string[],
  groupColumn: string,
  offsetThreshold = 1
): OperatingConditionMatrix {
  const names = Array.from(new Set(parameters.filter(Boolean)));
  if (!groupColumn || !names.length) return { groups: [], parameters: names, cells: [] };
  const groupSet = new Set<string>();
  for (const row of rows) groupSet.add(String(row[groupColumn] ?? '').trim() || '(blank)');
  const groups = Array.from(groupSet).sort();
  const cells: OperatingConditionCell[] = [];
  for (const parameter of names) {
    const buckets = groupValues(rows, parameter, groupColumn);
    const all = Array.from(buckets.values()).flat();
    if (!all.length) continue;
    const overallMean = mean(all);
    const sd = all.length > 1 ? stdDev(all) : null;
    for (const group of groups) {
      const values = buckets.get(group);
      if (!values || !values.length) continue;
      const groupMean = mean(values);
      const z = sd && sd > 0 ? (groupMean - overallMean) / sd : null;
      const direction: OperatingConditionCell['direction'] =
        z === null ? 'typical' : z >= offsetThreshold ? 'high' : z <= -offsetThreshold ? 'low' : 'typical';
      cells.push({ group, parameter, mean: groupMean, z, direction });
    }
  }
  return { groups, parameters: names, cells };
}

export type ProcessDeviation = {
  id: number;
  group: string;
  rowIndex: number;
  value: number;
  z: number;
  direction: 'high' | 'low';
};

export type DeviationScan = {
  deviations: ProcessDeviation[];
  analyzed: number;
  groups: number;
};

/**
 * Robust outliers for one parameter, with the baseline taken inside each group
 * when a group column is supplied, so a machine offset is not a deviation.
 */
export function detectDeviations(
  rows: Row[],
  parameter: string,
  groupColumn?: string,
  threshold = 3.2
): DeviationScan {
  if (!parameter) return { deviations: [], analyzed: 0, groups: 0 };
  const buckets = new Map<string, { index: number; value: number; id: number }[]>();
  rows.forEach((row, index) => {
    const raw = row[parameter];
    if (raw === null || raw === undefined || raw === '') return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const group = (groupColumn && String(row[groupColumn] ?? '').trim()) || 'All rows';
    const bucket = buckets.get(group);
    if (bucket) bucket.push({ index, value, id: Number(row.__id ?? index) });
    else buckets.set(group, [{ index, value, id: Number(row.__id ?? index) }]);
  });
  const deviations: ProcessDeviation[] = [];
  let analyzed = 0;
  let groups = 0;
  for (const [group, entries] of buckets) {
    if (entries.length < 5) continue;
    groups++;
    analyzed += entries.length;
    const values = entries.map((entry) => entry.value);
    const center = median(values);
    const mad = median(values.map((value) => Math.abs(value - center)));
    const scale = mad * 1.4826;
    if (!(scale > 1e-9)) continue;
    for (const entry of entries) {
      const z = (entry.value - center) / scale;
      if (Math.abs(z) > threshold) {
        deviations.push({
          id: entry.id,
          group,
          rowIndex: entry.index,
          value: entry.value,
          z,
          direction: z >= 0 ? 'high' : 'low',
        });
      }
    }
  }
  return { deviations, analyzed, groups };
}

export type ProcessShift = {
  group: string;
  count: number;
  firstMean: number;
  secondMean: number;
  change: number;
  shiftSd: number | null;
  direction: 'up' | 'down' | 'stable';
};

/** Half-split shift scan: second-half mean against the first half, in SD units. */
export function detectShifts(
  rows: Row[],
  parameter: string,
  groupColumn?: string,
  threshold = 1
): ProcessShift[] {
  if (!parameter) return [];
  const buckets = new Map<string, { index: number; value: number }[]>();
  rows.forEach((row, index) => {
    const raw = row[parameter];
    if (raw === null || raw === undefined || raw === '') return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const group = (groupColumn && String(row[groupColumn] ?? '').trim()) || 'All rows';
    const bucket = buckets.get(group);
    if (bucket) bucket.push({ index, value });
    else buckets.set(group, [{ index, value }]);
  });
  const out: ProcessShift[] = [];
  for (const [group, entries] of buckets) {
    if (entries.length < 6) continue;
    const ordered = [...entries].sort((a, b) => a.index - b.index);
    const half = Math.floor(ordered.length / 2);
    const first = ordered.slice(0, half).map((entry) => entry.value);
    const second = ordered.slice(ordered.length - half).map((entry) => entry.value);
    const firstMean = mean(first);
    const secondMean = mean(second);
    const change = secondMean - firstMean;
    const sd = stdDev(ordered.map((entry) => entry.value));
    const shiftSd = sd > 0 ? change / sd : null;
    out.push({
      group,
      count: ordered.length,
      firstMean,
      secondMean,
      change,
      shiftSd,
      direction: shiftSd === null ? 'stable' : shiftSd >= threshold ? 'up' : shiftSd <= -threshold ? 'down' : 'stable',
    });
  }
  return out.sort((a, b) => Math.abs(b.shiftSd ?? 0) - Math.abs(a.shiftSd ?? 0) || a.group.localeCompare(b.group));
}

export type OptimizationFactor = {
  name: string;
  overallMean: number;
  bestMean: number;
  effectSd: number | null;
  recommendation: 'increase' | 'decrease' | 'hold';
  windowLow: number;
  windowHigh: number;
};

export type ProcessOptimization = {
  response: string;
  goal: 'maximize' | 'minimize';
  rowsUsed: number;
  bestCount: number;
  overallResponse: number;
  bestResponse: number;
  factors: OptimizationFactor[];
  note: string;
};

/**
 * Observed operating window: the factor means in the best-performing quarter of
 * the rows, compared with the fleet mean in standard deviations. Association,
 * not a designed experiment.
 */
export function optimizeProcess(
  rows: Row[],
  response: string,
  factors: string[],
  goal: 'maximize' | 'minimize' = 'maximize'
): ProcessOptimization | null {
  const names = Array.from(new Set(factors.filter((name) => name && name !== response)));
  if (!response || !names.length) return null;
  const usable = rows
    .map((row) => ({ row, value: Number(row[response]) }))
    .filter((entry) => entry.row[response] !== null && entry.row[response] !== undefined && Number.isFinite(entry.value));
  if (usable.length < 8) return null;
  usable.sort((a, b) => (goal === 'maximize' ? b.value - a.value : a.value - b.value));
  const bestCount = Math.max(3, Math.ceil(usable.length * 0.25));
  const best = usable.slice(0, bestCount);
  const overallResponse = mean(usable.map((entry) => entry.value));
  const bestResponse = mean(best.map((entry) => entry.value));
  const factorResults: OptimizationFactor[] = [];
  for (const name of names) {
    const overallValues = numericSeries(rows, name).map((entry) => entry.value);
    const bestValues = best
      .map((entry) => {
        const raw = entry.row[name];
        if (raw === null || raw === undefined || raw === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) ? value : null;
      })
      .filter((value): value is number => value !== null);
    if (!overallValues.length || !bestValues.length) continue;
    const overallMean = mean(overallValues);
    const bestMean = mean(bestValues);
    const sd = overallValues.length > 1 ? stdDev(overallValues) : null;
    const effectSd = sd && sd > 0 ? (bestMean - overallMean) / sd : null;
    const recommendation: OptimizationFactor['recommendation'] =
      effectSd === null || Math.abs(effectSd) < 0.2 ? 'hold' : effectSd > 0 ? 'increase' : 'decrease';
    factorResults.push({
      name,
      overallMean,
      bestMean,
      effectSd,
      recommendation,
      windowLow: quantile(bestValues, 0.1) ?? bestMean,
      windowHigh: quantile(bestValues, 0.9) ?? bestMean,
    });
  }
  if (!factorResults.length) return null;
  factorResults.sort((a, b) => Math.abs(b.effectSd ?? 0) - Math.abs(a.effectSd ?? 0) || a.name.localeCompare(b.name));
  return {
    response,
    goal,
    rowsUsed: usable.length,
    bestCount,
    overallResponse,
    bestResponse,
    factors: factorResults,
    note:
      'Observed operating window from the best-performing quarter of rows, not a designed experiment. Factor settings move together, so the window is a starting point for a controlled trial.',
  };
}

import type { Column, Row } from './types';

/**
 * Predictive maintenance: equipment health, condition, degradation, trends,
 * abnormal behaviour, failure intervals and priority.
 *
 * Everything runs on the current scope's rows. Risk figures are transparent
 * heuristics over observed failures, downtime and condition readings, not
 * trained models; model development, supervised learning and the model
 * registry remain the place for fitted failure models. No row leaves the
 * workspace and no vendor maintenance feed is called.
 */

export type MaintenanceRecord = {
  id: number;
  asset: string;
  date: string;
  failed: boolean;
  downtimeMin: number | null;
  value: number | null;
  criticality: string;
};

export type MaintenanceColumns = {
  asset: string;
  date: string;
  failure: string;
  downtime: string;
  value: string;
  criticality: string;
};

export type ExtractResult = {
  records: MaintenanceRecord[];
  skipped: number;
};

const norm = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

function bestColumn(columns: Column[], patterns: RegExp[], type?: Column['type']): string {
  const ranked = columns
    .filter((column) => !type || column.type === type)
    .map((column) => ({ name: column.name, rank: patterns.findIndex((pattern) => pattern.test(norm(column.name))) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return ranked[0]?.name ?? '';
}

/** Guesses the columns a maintenance event table uses. */
export function findMaintenanceColumns(columns: Column[]): MaintenanceColumns {
  const date = bestColumn(columns, [/^(date|day|timestamp|eventdate|recorddate)$/, /(date|time)$/], 'date');
  const asset = bestColumn(
    columns,
    [
      /^(machine|equipment|asset|unit|pump|compressor|tool|device|vehicle)$/,
      /^(line|cell|station|workcenter)$/,
      /(asset|machine|equipment|unit)id$/,
      /(machine|asset|equipment|unit)$/,
    ],
    'string'
  );
  const failure = bestColumn(columns, [
    /^(failure|failed|isfailure|breakdown|fault|incident|repair)$/,
    /(failure|breakdown|fault)$/,
  ]);
  const downtime = bestColumn(
    columns,
    [
      /^(downtime|downtimemin|downtimeminutes|repairtime|repairminutes|durationmin)$/,
      /(downtime|repairtime|durationminutes)/,
    ],
    'number'
  );
  const value = bestColumn(
    columns,
    [
      /(vibration|temperature|pressure|cycle|yield|efficiency|performance|quality|variance|speed|torque|throughput)/,
      /(output|production|units|runtime)/,
    ],
    'number'
  );
  const criticality = bestColumn(columns, [/^(criticality|priority|criticalityclass|tier|riskclass)$/], 'string');
  return { asset, date, failure, downtime, value, criticality };
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toDateText(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(`${text}T00:00:00Z`)) ? text : null;
}

/** Reads 1/0, true/false, yes/no and worded failure values. */
export function readFailureFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return false;
  if (/^(1|y|yes|true|t|fail|failure|failed|breakdown|fault|repair)$/.test(text)) return true;
  const numeric = Number(text);
  return Number.isFinite(numeric) ? numeric !== 0 : false;
}

/** Reads maintenance events with a usable date, asset and failure flag. */
export function extractMaintenanceRecords(
  rows: Row[],
  columns: MaintenanceColumns
): ExtractResult {
  const records: MaintenanceRecord[] = [];
  let skipped = 0;
  if (!columns.date) return { records, skipped: rows.length };
  rows.forEach((row, index) => {
    const date = toDateText(row[columns.date]);
    if (!date) {
      skipped++;
      return;
    }
    const rawId = toNumber(row.__id);
    records.push({
      id: rawId === null ? index : rawId,
      asset: (columns.asset && String(row[columns.asset] ?? '').trim()) || 'All equipment',
      date,
      failed: columns.failure ? readFailureFlag(row[columns.failure]) : false,
      downtimeMin: columns.downtime ? toNumber(row[columns.downtime]) : null,
      value: columns.value ? toNumber(row[columns.value]) : null,
      criticality: (columns.criticality && String(row[columns.criticality] ?? '').trim()) || '',
    });
  });
  return { records, skipped };
}

const DAY_MS = 86_400_000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function quantile(values: number[], fraction: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

export type EquipmentHealth = {
  asset: string;
  events: number;
  failures: number;
  downtimeMin: number;
  downtimePerFailureMin: number | null;
  mtbfDays: number | null;
  mttrMin: number | null;
  availability: number | null;
  lastFailure: string | null;
  daysSinceLastFailure: number | null;
  failureRatePer30Days: number | null;
  windowDays: number;
  criticality: string;
};

/** Per-asset health from the observed window between the first and last event. */
export function equipmentHealth(records: MaintenanceRecord[], asOf?: string): EquipmentHealth[] {
  if (!records.length) return [];
  const dates = records.map((record) => record.date).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const windowDays = Math.max(1, daysBetween(first, last) + 1);
  const reference = asOf && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : last;
  const byAsset = new Map<string, MaintenanceRecord[]>();
  for (const record of records) {
    const bucket = byAsset.get(record.asset);
    if (bucket) bucket.push(record);
    else byAsset.set(record.asset, [record]);
  }
  return Array.from(byAsset.entries())
    .map(([asset, events]) => {
      const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      const failures = sorted.filter((record) => record.failed);
      const downtimeMin = sorted.reduce((total, record) => total + (record.downtimeMin ?? 0), 0);
      const repairTimes = failures.map((record) => record.downtimeMin).filter((value): value is number => value !== null);
      const failureDates = failures.map((record) => record.date).sort();
      const intervals: number[] = [];
      for (let index = 1; index < failureDates.length; index++) {
        intervals.push(daysBetween(failureDates[index - 1], failureDates[index]));
      }
      const lastFailure = failureDates.length ? failureDates[failureDates.length - 1] : null;
      const windowMinutes = windowDays * 1440;
      return {
        asset,
        events: sorted.length,
        failures: failures.length,
        downtimeMin,
        downtimePerFailureMin: mean(repairTimes),
        mtbfDays: mean(intervals),
        mttrMin: mean(repairTimes),
        availability: windowMinutes > 0 ? Math.max(0, Math.min(1, (windowMinutes - downtimeMin) / windowMinutes)) : null,
        lastFailure,
        daysSinceLastFailure: lastFailure ? Math.max(0, daysBetween(lastFailure, reference)) : null,
        failureRatePer30Days: (failures.length / windowDays) * 30,
        windowDays,
        criticality: sorted.find((record) => record.criticality)?.criticality ?? '',
      };
    })
    .sort((a, b) => b.failures - a.failures || b.downtimeMin - a.downtimeMin || a.asset.localeCompare(b.asset));
}

export type TrendPeriod = {
  key: string;
  events: number;
  failures: number;
  downtimeMin: number;
  failureRate: number | null;
};

/** Monthly or weekly maintenance volume and failure rate. */
export function maintenanceTrend(records: MaintenanceRecord[], unit: 'month' | 'week' = 'month'): TrendPeriod[] {
  const buckets = new Map<string, { events: number; failures: number; downtimeMin: number }>();
  for (const record of records) {
    const key = unit === 'month' ? record.date.slice(0, 7) : `${record.date.slice(0, 4)}-W${isoWeek(record.date)}`;
    const entry = buckets.get(key) ?? { events: 0, failures: 0, downtimeMin: 0 };
    entry.events++;
    if (record.failed) entry.failures++;
    entry.downtimeMin += record.downtimeMin ?? 0;
    buckets.set(key, entry);
  }
  return Array.from(buckets.entries())
    .map(([key, entry]) => ({
      key,
      events: entry.events,
      failures: entry.failures,
      downtimeMin: entry.downtimeMin,
      failureRate: entry.events ? entry.failures / entry.events : null,
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function isoWeek(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  const day = new Date(time).getUTCDay() || 7;
  const thursday = new Date(time + (4 - day) * DAY_MS);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / DAY_MS + 1) / 7);
  return String(week).padStart(2, '0');
}

export type Degradation = {
  asset: string;
  readings: number;
  firstValue: number;
  lastValue: number;
  changePct: number | null;
  slopePerEvent: number;
  direction: 'rising' | 'falling' | 'stable';
};

/** Least-squares trend of a condition measure per asset, in event order. */
export function machineDegradation(records: MaintenanceRecord[], stableBandPct = 2): Degradation[] {
  const byAsset = new Map<string, MaintenanceRecord[]>();
  for (const record of records) {
    if (record.value === null) continue;
    const bucket = byAsset.get(record.asset);
    if (bucket) bucket.push(record);
    else byAsset.set(record.asset, [record]);
  }
  const out: Degradation[] = [];
  for (const [asset, entries] of byAsset) {
    if (entries.length < 3) continue;
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    const values = sorted.map((entry) => entry.value as number);
    const n = values.length;
    const meanX = (n - 1) / 2;
    const meanY = values.reduce((total, value) => total + value, 0) / n;
    let numerator = 0;
    let denominator = 0;
    values.forEach((value, index) => {
      numerator += (index - meanX) * (value - meanY);
      denominator += (index - meanX) ** 2;
    });
    const slopePerEvent = denominator > 0 ? numerator / denominator : 0;
    const firstValue = values[0];
    const lastValue = values[n - 1];
    // The fitted change keeps the direction consistent with the slope, unlike a
    // first-to-last difference that a single noisy reading can invert.
    const fittedChange = slopePerEvent * (n - 1);
    const changePct = firstValue !== 0 ? (fittedChange / Math.abs(firstValue)) * 100 : null;
    const direction =
      changePct !== null && Math.abs(changePct) <= stableBandPct ? 'stable' : slopePerEvent > 0 ? 'rising' : slopePerEvent < 0 ? 'falling' : 'stable';
    out.push({ asset, readings: n, firstValue, lastValue, changePct, slopePerEvent, direction });
  }
  return out.sort((a, b) => Math.abs(b.slopePerEvent) - Math.abs(a.slopePerEvent) || a.asset.localeCompare(b.asset));
}

export type AbnormalReading = {
  id: number;
  asset: string;
  date: string;
  value: number;
  z: number;
  direction: 'high' | 'low';
};

/** Robust median/MAD outlier detection on a condition measure. */
export function abnormalReadings(records: MaintenanceRecord[], threshold = 3.2): AbnormalReading[] {
  const measured = records.filter((record): record is MaintenanceRecord & { value: number } => record.value !== null);
  if (measured.length < 5) return [];
  const values = measured.map((record) => record.value);
  const center = median(values) ?? 0;
  const mad = median(values.map((value) => Math.abs(value - center))) ?? 0;
  const scale = mad * 1.4826;
  if (scale <= 1e-9) return [];
  return measured
    .map((record) => ({
      id: record.id,
      asset: record.asset,
      date: record.date,
      value: record.value,
      z: (record.value - center) / scale,
      direction: record.value - center >= 0 ? ('high' as const) : ('low' as const),
    }))
    .filter((entry) => Math.abs(entry.z) > threshold)
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || a.id - b.id);
}

export type FailureForecast = {
  asset: string;
  failures: number;
  meanIntervalDays: number;
  sdDays: number | null;
  nextDue: string;
  dueInDays: number;
  overdue: boolean;
  withinHorizon: boolean;
  confidence: 'low' | 'medium' | 'high';
};

/** Estimates the next failure date from observed inter-failure intervals. */
export function failureForecast(
  records: MaintenanceRecord[],
  asOf: string,
  horizonDays = 30
): FailureForecast[] {
  const byAsset = new Map<string, string[]>();
  for (const record of records) {
    if (!record.failed) continue;
    const bucket = byAsset.get(record.asset);
    if (bucket) bucket.push(record.date);
    else byAsset.set(record.asset, [record.date]);
  }
  const out: FailureForecast[] = [];
  for (const [asset, dates] of byAsset) {
    if (dates.length < 2) continue;
    const sorted = [...dates].sort();
    const intervals: number[] = [];
    for (let index = 1; index < sorted.length; index++) {
      const interval = daysBetween(sorted[index - 1], sorted[index]);
      if (interval > 0) intervals.push(interval);
    }
    if (!intervals.length) continue;
    const meanIntervalDays = mean(intervals) as number;
    const variance = intervals.length > 1 ? mean(intervals.map((value) => (value - meanIntervalDays) ** 2)) : null;
    const nextDue = new Date(Date.parse(`${sorted[sorted.length - 1]}T00:00:00Z`) + meanIntervalDays * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const dueInDays = daysBetween(asOf, nextDue);
    out.push({
      asset,
      failures: sorted.length,
      meanIntervalDays,
      sdDays: variance === null ? null : Math.sqrt(variance),
      nextDue,
      dueInDays,
      overdue: dueInDays < 0,
      withinHorizon: dueInDays <= horizonDays,
      confidence: intervals.length >= 8 ? 'high' : intervals.length >= 4 ? 'medium' : 'low',
    });
  }
  return out.sort((a, b) => a.dueInDays - b.dueInDays || b.failures - a.failures || a.asset.localeCompare(b.asset));
}

export type ConditionBand = 'normal' | 'warning' | 'critical';

export type ConditionReading = {
  asset: string;
  value: number;
  date: string;
  band: ConditionBand;
};

/** Latest condition reading per asset against warning/critical limits (higher is worse). */
export function conditionReadings(
  records: MaintenanceRecord[],
  warning: number,
  critical: number
): ConditionReading[] {
  const latest = new Map<string, MaintenanceRecord & { value: number }>();
  for (const record of records) {
    if (record.value === null) continue;
    const current = latest.get(record.asset);
    if (!current || record.date > current.date || (record.date === current.date && record.id > current.id)) {
      latest.set(record.asset, record as MaintenanceRecord & { value: number });
    }
  }
  const warnAt = Math.min(warning, critical);
  const criticalAt = Math.max(warning, critical);
  return Array.from(latest.values())
    .map((record) => ({
      asset: record.asset,
      value: record.value,
      date: record.date,
      band: (record.value >= criticalAt ? 'critical' : record.value >= warnAt ? 'warning' : 'normal') as ConditionBand,
    }))
    .sort((a, b) => b.value - a.value || a.asset.localeCompare(b.asset));
}

export type MaintenancePriority = {
  asset: string;
  score: number;
  band: 'critical' | 'high' | 'watch' | 'normal';
  reasons: string[];
};

type PriorityInput = {
  health: EquipmentHealth[];
  forecast: FailureForecast[];
  degradation: Degradation[];
  conditions: ConditionReading[];
};

/**
 * Ranks equipment with a transparent 0–100 score: failure frequency, downtime
 * per failure, due/overdue failures, degrading condition and criticality.
 */
export function maintenancePriorities({ health, forecast, degradation, conditions }: PriorityInput): MaintenancePriority[] {
  if (!health.length) return [];
  const rate = health.map((entry) => entry.failureRatePer30Days ?? 0);
  const downtime = health.map((entry) => entry.downtimePerFailureMin ?? 0);
  const maxRate = Math.max(1e-9, ...rate);
  const maxDowntime = Math.max(1e-9, ...downtime);
  const forecastByAsset = new Map(forecast.map((entry) => [entry.asset, entry]));
  const degradationByAsset = new Map(degradation.map((entry) => [entry.asset, entry]));
  const conditionByAsset = new Map(conditions.map((entry) => [entry.asset, entry]));
  return health
    .map((entry) => {
      const reasons: string[] = [];
      const failurePart = (35 * (entry.failureRatePer30Days ?? 0)) / maxRate;
      const downtimePart = (25 * (entry.downtimePerFailureMin ?? 0)) / maxDowntime;
      const due = forecastByAsset.get(entry.asset);
      const duePart = due ? (due.overdue ? 20 : due.withinHorizon ? 12 : 0) : 0;
      const degradationEntry = degradationByAsset.get(entry.asset);
      const degrading = degradationEntry?.direction ?? 'stable';
      const degradationPart = degrading === 'stable' ? 0 : 10;
      const condition = conditionByAsset.get(entry.asset);
      const conditionPart = condition?.band === 'critical' ? 10 : condition?.band === 'warning' ? 5 : 0;
      if (entry.failures > 0) reasons.push(`${entry.failures} failure${entry.failures === 1 ? '' : 's'} in ${entry.windowDays} days`);
      if (entry.downtimePerFailureMin !== null && entry.downtimePerFailureMin > 0) {
        reasons.push(`${Math.round(entry.downtimePerFailureMin)} min mean repair`);
      }
      if (due?.overdue) reasons.push(`next failure past due (${due.nextDue})`);
      else if (due?.withinHorizon) reasons.push(`next failure due ${due.nextDue}`);
      if (degrading !== 'stable') {
        reasons.push(`condition measure ${degrading} ${Math.abs(degradationEntry?.changePct ?? 0).toFixed(1)}%`);
      }
      if (condition && condition.band !== 'normal') reasons.push(`condition ${condition.band} at ${formatValue(condition.value)}`);
      if (entry.criticality && /critical|high|a|1/i.test(entry.criticality) && !/^low/i.test(entry.criticality)) {
        reasons.push(`criticality ${entry.criticality}`);
      }
      const criticalityPart = entry.criticality && /critical|high|a|1/i.test(entry.criticality) && !/^low/i.test(entry.criticality) ? 10 : 0;
      const score = Math.max(0, Math.min(100, Math.round(failurePart + downtimePart + duePart + degradationPart + conditionPart + criticalityPart)));
      return {
        asset: entry.asset,
        score,
        band: (score >= 70 ? 'critical' : score >= 45 ? 'high' : score >= 20 ? 'watch' : 'normal') as MaintenancePriority['band'],
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score || a.asset.localeCompare(b.asset));
}

function formatValue(value: number): string {
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** Percentiles of the latest condition reading per asset, used to seed limit inputs. */
export function conditionPercentiles(records: MaintenanceRecord[]): {
  p50: number | null;
  p90: number | null;
  p95: number | null;
} {
  const latest = new Map<string, MaintenanceRecord>();
  for (const record of records) {
    if (record.value === null) continue;
    const current = latest.get(record.asset);
    if (!current || record.date > current.date) latest.set(record.asset, record);
  }
  const values = Array.from(latest.values())
    .map((record) => record.value)
    .filter((value): value is number => value !== null);
  return { p50: quantile(values, 0.5), p90: quantile(values, 0.9), p95: quantile(values, 0.95) };
}

import type { Row } from './types';
import { median, stdDev } from './stats';

/**
 * Time-series analytics for the Statistics panel.
 *
 * Rows are bucketed by day, ISO week, month, quarter or year and aggregated
 * into an evenly spaced series, filling gaps so trend and seasonality see real
 * elapsed time. Everything here is pure and deterministic: the same rows and
 * options produce the same buckets, forecasts and backtest metrics.
 */

export type TimePeriod = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type TimeAggregation = 'sum' | 'avg' | 'count' | 'min' | 'max';

export type TimePoint = {
  key: string;
  label: string;
  time: number;
  value: number | null;
  count: number;
};

export type TimeSeries = {
  dateColumn: string;
  valueColumn: string;
  period: TimePeriod;
  aggregation: TimeAggregation;
  points: TimePoint[];
};

export type Trend = {
  slope: number;
  intercept: number;
  r2: number;
  start: number;
  end: number;
  change: number;
  changePct: number | null;
};

export type Seasonality = {
  cycle: number;
  labels: string[];
  indices: number[];
  strength: number;
};

export type Anomaly = {
  index: number;
  key: string;
  label: string;
  value: number;
  expected: number;
  z: number;
  direction: 'above' | 'below';
};

export type SeriesComparison = {
  first: TimePoint | null;
  latest: TimePoint | null;
  previous: TimePoint | null;
  change: number | null;
  changePct: number | null;
  yearAgo: TimePoint | null;
  yearChange: number | null;
  yearChangePct: number | null;
  best: TimePoint | null;
  worst: TimePoint | null;
  mean: number;
  median: number;
  sd: number;
};

export type ForecastPoint = { key: string; label: string; time: number; value: number };
export type ForecastMethod = 'naive' | 'seasonal-naive' | 'trend' | 'trend-season' | 'holt-winters';
export type Forecast = { method: ForecastMethod; horizon: number; points: ForecastPoint[]; parameters?: Record<string, number> };
export type Backtest = { method: ForecastMethod; n: number; mae: number; rmse: number; mape: number | null };

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function utcDate(time: number): Date {
  return new Date(time);
}

function startOfDay(time: number): number {
  return Math.floor(time / DAY) * DAY;
}

/** Monday 00:00 UTC of the week containing `time`. */
function startOfWeek(time: number): number {
  const day = utcDate(time).getUTCDay();
  const offset = (day + 6) % 7;
  return startOfDay(time) - offset * DAY;
}

function parseDate(raw: unknown): number | null {
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : null;
  if (raw === null || raw === undefined || raw === '') return null;
  const text = String(raw).slice(0, 10);
  const time = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(time) ? time : null;
}

function bucketStart(time: number, period: TimePeriod): number {
  const date = utcDate(time);
  switch (period) {
    case 'day':
      return startOfDay(time);
    case 'week':
      return startOfWeek(time);
    case 'month':
      return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    case 'quarter':
      return Date.UTC(date.getUTCFullYear(), Math.floor(date.getUTCMonth() / 3) * 3, 1);
    default:
      return Date.UTC(date.getUTCFullYear(), 0, 1);
  }
}

function nextPeriod(time: number, period: TimePeriod): number {
  const date = utcDate(time);
  switch (period) {
    case 'day':
      return time + DAY;
    case 'week':
      return time + 7 * DAY;
    case 'month':
      return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    case 'quarter':
      return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 3, 1);
    default:
      return Date.UTC(date.getUTCFullYear() + 1, 0, 1);
  }
}

function isoWeek(time: number): { year: number; week: number } {
  const date = utcDate(time);
  const day = (date.getUTCDay() + 6) % 7;
  const thursday = new Date(time + (3 - day) * DAY);
  const firstThursday = Date.UTC(thursday.getUTCFullYear(), 0, 4);
  const firstDay = (new Date(firstThursday).getUTCDay() + 6) % 7;
  const week = 1 + Math.round((thursday.getTime() - (firstThursday - firstDay * DAY)) / (7 * DAY));
  return { year: thursday.getUTCFullYear(), week };
}

function labelFor(time: number, period: TimePeriod): string {
  const date = utcDate(time);
  switch (period) {
    case 'day':
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    case 'week': {
      const { year, week } = isoWeek(time);
      return `${year}-W${String(week).padStart(2, '0')}`;
    }
    case 'month':
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    case 'quarter':
      return `${date.getUTCFullYear()} Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
    default:
      return String(date.getUTCFullYear());
  }
}

function keyFor(time: number, period: TimePeriod): string {
  const date = utcDate(time);
  const day = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  if (period === 'month') return day.slice(0, 7);
  if (period === 'quarter') return `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
  if (period === 'year') return String(date.getUTCFullYear());
  return day;
}

function aggregate(values: number[], aggregation: TimeAggregation): number | null {
  if (!values.length) return null;
  switch (aggregation) {
    case 'count':
      return values.length;
    case 'avg':
      return values.reduce((total, value) => total + value, 0) / values.length;
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
    default:
      return values.reduce((total, value) => total + value, 0);
  }
}

/**
 * Bucket rows into an evenly spaced series. Gaps are filled with zero for sum
 * and count (no activity in that period) and null for averages and extrema,
 * where a missing period has no meaningful value.
 */
export function buildTimeSeries(
  rows: Row[],
  dateColumn: string,
  valueColumn: string,
  options: { period?: TimePeriod; aggregation?: TimeAggregation; fillGaps?: boolean } = {}
): TimeSeries {
  const period = options.period ?? 'month';
  const aggregation = options.aggregation ?? 'sum';
  const fillGaps = options.fillGaps ?? true;

  const buckets = new Map<number, { values: number[]; count: number }>();
  for (const row of rows) {
    const date = parseDate(row[dateColumn]);
    if (date === null) continue;
    const start = bucketStart(date, period);
    const bucket = buckets.get(start) ?? { values: [], count: 0 };
    bucket.count++;
    if (aggregation === 'count') {
      bucket.values.push(1);
    } else {
      const value = Number(row[valueColumn]);
      if (Number.isFinite(value)) bucket.values.push(value);
    }
    buckets.set(start, bucket);
  }

  if (!buckets.size) {
    return { dateColumn, valueColumn, period, aggregation, points: [] };
  }

  const starts = Array.from(buckets.keys()).sort((a, b) => a - b);
  const points: TimePoint[] = [];
  const first = starts[0];
  const last = starts[starts.length - 1];
  const useZero = aggregation === 'sum' || aggregation === 'count';
  let time = first;
  while (fillGaps ? time <= last : buckets.has(time)) {
    const bucket = buckets.get(time);
    const values = bucket?.values ?? [];
    points.push({
      key: keyFor(time, period),
      label: labelFor(time, period),
      time,
      value: bucket ? aggregate(values, aggregation) : useZero ? 0 : null,
      count: bucket?.count ?? 0,
    });
    if (!fillGaps && !buckets.has(time)) break;
    const next = nextPeriod(time, period);
    if (next <= time) break;
    time = next;
  }

  return { dateColumn, valueColumn, period, aggregation, points };
}

function usable(points: TimePoint[]): { index: number; value: number }[] {
  return points
    .map((point, index) => ({ index, value: point.value }))
    .filter((entry): entry is { index: number; value: number } => entry.value !== null && Number.isFinite(entry.value));
}

/** Ordinary least-squares trend against the period index. */
export function linearTrend(series: TimeSeries): Trend | null {
  const values = usable(series.points);
  if (values.length < 2) return null;
  const n = values.length;
  const meanX = values.reduce((total, entry) => total + entry.index, 0) / n;
  const meanY = values.reduce((total, entry) => total + entry.value, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const entry of values) {
    sxx += (entry.index - meanX) ** 2;
    sxy += (entry.index - meanX) * (entry.value - meanY);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let sse = 0;
  let sst = 0;
  for (const entry of values) {
    const fitted = intercept + slope * entry.index;
    sse += (entry.value - fitted) ** 2;
    sst += (entry.value - meanY) ** 2;
  }
  const r2 = sst === 0 ? (sse === 0 ? 1 : 0) : Math.max(0, Math.min(1, 1 - sse / sst));
  const start = intercept;
  const end = intercept + slope * (series.points.length - 1);
  return {
    slope,
    intercept,
    r2,
    start,
    end,
    change: end - start,
    changePct: start !== 0 ? ((end - start) / Math.abs(start)) * 100 : null,
  };
}

/** Trailing moving average; null until a complete window is available. */
export function movingAverage(series: TimeSeries, window = 6): (number | null)[] {
  const size = Math.max(2, Math.round(window));
  return series.points.map((_, index) => {
    if (index < size - 1) return null;
    const slice = series.points.slice(index - size + 1, index + 1);
    if (slice.some((point) => point.value === null)) return null;
    return slice.reduce((total, point) => total + (point.value ?? 0), 0) / size;
  });
}

function seasonalCycle(period: TimePeriod): number {
  switch (period) {
    case 'month':
      return 12;
    case 'quarter':
      return 4;
    case 'day':
      return 7;
    default:
      return 0;
  }
}

function slotFor(point: TimePoint, period: TimePeriod): number {
  const date = utcDate(point.time);
  if (period === 'month') return date.getUTCMonth();
  if (period === 'quarter') return Math.floor(date.getUTCMonth() / 3);
  if (period === 'day') return (date.getUTCDay() + 6) % 7;
  return 0;
}

function seasonalLabels(period: TimePeriod): string[] {
  if (period === 'month') return MONTHS;
  if (period === 'quarter') return ['Q1', 'Q2', 'Q3', 'Q4'];
  if (period === 'day') return WEEKDAYS;
  return [];
}

/**
 * Additive seasonal indices after removing the linear trend. The strength is
 * the share of detrended variance explained by the seasonal means.
 */
export function seasonality(series: TimeSeries): Seasonality | null {
  const cycle = seasonalCycle(series.period);
  if (!cycle) return null;
  const values = usable(series.points);
  if (values.length < cycle * 2) return null;
  const trend = linearTrend(series);
  if (!trend) return null;
  const slots = new Map<number, number[]>();
  const residuals: { index: number; value: number }[] = [];
  for (const entry of values) {
    const fitted = trend.intercept + trend.slope * entry.index;
    const residual = entry.value - fitted;
    residuals.push({ index: entry.index, value: residual });
    const slot = slotFor(series.points[entry.index], series.period);
    const list = slots.get(slot) ?? [];
    list.push(residual);
    slots.set(slot, list);
  }
  const slotAverages = Array.from({ length: cycle }, (_, slot) => {
    const list = slots.get(slot);
    return list && list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
  });
  const present = slotAverages.filter((value): value is number => value !== null);
  const centre = present.length ? present.reduce((sum, value) => sum + value, 0) / present.length : 0;
  const indices = slotAverages.map((value) => (value === null ? 0 : value - centre));
  const remainder = residuals.map((entry) => entry.value - indices[slotFor(series.points[entry.index], series.period)]);
  const residualMean = residuals.reduce((sum, entry) => sum + entry.value, 0) / residuals.length;
  const residualVariance = residuals.reduce((sum, entry) => sum + (entry.value - residualMean) ** 2, 0) / residuals.length;
  const remainderMean = remainder.reduce((sum, value) => sum + value, 0) / remainder.length;
  const remainderVariance = remainder.reduce((sum, value) => sum + (value - remainderMean) ** 2, 0) / remainder.length;
  const strength = residualVariance > 0 ? Math.max(0, Math.min(1, 1 - remainderVariance / residualVariance)) : 0;
  return { cycle, labels: seasonalLabels(series.period), indices, strength };
}

/** Autocorrelation at lags 1..maxLag, skipped where a pair has a gap. */
export function autocorrelation(series: TimeSeries, maxLag = 12): { lag: number; correlation: number; n: number }[] {
  const points = series.points;
  const limit = Math.max(1, Math.min(Math.round(maxLag), Math.floor(points.length / 2)));
  const out: { lag: number; correlation: number; n: number }[] = [];
  for (let lag = 1; lag <= limit; lag++) {
    const pairs: [number, number][] = [];
    for (let index = lag; index < points.length; index++) {
      const first = points[index - lag].value;
      const second = points[index].value;
      if (first !== null && second !== null) pairs.push([first, second]);
    }
    if (pairs.length < 3) {
      out.push({ lag, correlation: 0, n: pairs.length });
      continue;
    }
    const meanFirst = pairs.reduce((sum, pair) => sum + pair[0], 0) / pairs.length;
    const meanSecond = pairs.reduce((sum, pair) => sum + pair[1], 0) / pairs.length;
    let covariance = 0;
    let firstVariance = 0;
    let secondVariance = 0;
    for (const [first, second] of pairs) {
      covariance += (first - meanFirst) * (second - meanSecond);
      firstVariance += (first - meanFirst) ** 2;
      secondVariance += (second - meanSecond) ** 2;
    }
    const denominator = Math.sqrt(firstVariance * secondVariance);
    out.push({ lag, correlation: denominator > 0 ? covariance / denominator : 0, n: pairs.length });
  }
  return out;
}

/**
 * Trailing-window anomaly detection. The expected value is the mean of the
 * prior `window` periods and z is measured against their standard deviation.
 */
export function detectAnomalies(series: TimeSeries, window = 6, threshold = 2.5): Anomaly[] {
  const size = Math.max(2, Math.round(window));
  const allValues = series.points
    .map((point) => point.value)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const globalSpread = allValues.length > 1 ? stdDev(allValues) : 0;
  const out: Anomaly[] = [];
  for (let index = 0; index < series.points.length; index++) {
    const point = series.points[index];
    if (point.value === null || index < size) continue;
    const prior = series.points.slice(index - size, index).map((entry) => entry.value);
    if (prior.some((value) => value === null)) continue;
    const values = prior as number[];
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    // A constant stretch has zero local spread; fall back to the series spread
    // so a genuine spike after a flat run is still reported.
    const spread = stdDev(values) || globalSpread;
    if (!(spread > 0)) continue;
    const z = (point.value - mean) / spread;
    if (Math.abs(z) >= threshold) {
      out.push({
        index,
        key: point.key,
        label: point.label,
        value: point.value,
        expected: mean,
        z,
        direction: z > 0 ? 'above' : 'below',
      });
    }
  }
  return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
}

export function compareSeries(series: TimeSeries): SeriesComparison {
  const values = series.points.filter((point): point is TimePoint & { value: number } => point.value !== null);
  const latest = values.length ? values[values.length - 1] : null;
  const previous = values.length > 1 ? values[values.length - 2] : null;
  const cycle = seasonalCycle(series.period) || (series.period === 'week' ? 52 : 1);
  const yearAgo = values.length > cycle ? values[values.length - 1 - cycle] : null;
  const numeric = values.map((point) => point.value);
  const change = latest && previous ? latest.value - previous.value : null;
  const yearChange = latest && yearAgo ? latest.value - yearAgo.value : null;
  return {
    first: values[0] ?? null,
    latest,
    previous,
    change,
    changePct: change !== null && previous && previous.value !== 0 ? (change / Math.abs(previous.value)) * 100 : null,
    yearAgo,
    yearChange,
    yearChangePct: yearChange !== null && yearAgo && yearAgo.value !== 0 ? (yearChange / Math.abs(yearAgo.value)) * 100 : null,
    best: values.length ? values.reduce((best, point) => (point.value > best.value ? point : best)) : null,
    worst: values.length ? values.reduce((worst, point) => (point.value < worst.value ? point : worst)) : null,
    mean: numeric.length ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : 0,
    median: numeric.length ? median(numeric) : 0,
    sd: numeric.length > 1 ? stdDev(numeric) : 0,
  };
}

function forecastStart(series: TimeSeries): TimePoint | null {
  return series.points.length ? series.points[series.points.length - 1] : null;
}

function futurePoints(series: TimeSeries, horizon: number, valueAt: (step: number) => number): ForecastPoint[] {
  const last = forecastStart(series);
  if (!last) return [];
  const points: ForecastPoint[] = [];
  let time = last.time;
  for (let step = 1; step <= horizon; step++) {
    time = nextPeriod(time, series.period);
    points.push({
      key: keyFor(time, series.period),
      label: labelFor(time, series.period),
      time,
      value: valueAt(step - 1),
    });
  }
  return points;
}

function trendSeasonForecast(series: TimeSeries, horizon: number): ForecastPoint[] | null {
  const trend = linearTrend(series);
  if (!trend) return null;
  const seasonal = seasonality(series);
  const n = series.points.length;
  return futurePoints(series, horizon, (step) => {
    const index = n + step;
    const slot = seasonal ? slotFor({ key: '', label: '', time: nextPeriodTime(series, step + 1), value: 0, count: 0 }, series.period) : 0;
    return trend.intercept + trend.slope * index + (seasonal ? seasonal.indices[slot] : 0);
  });
}

function nextPeriodTime(series: TimeSeries, steps: number): number {
  const last = forecastStart(series);
  if (!last) return Date.now();
  let time = last.time;
  for (let step = 0; step < steps; step++) time = nextPeriod(time, series.period);
  return time;
}

function holtWintersForecast(series: TimeSeries, horizon: number, alpha = 0.3, beta = 0.1, gamma = 0.3): ForecastPoint[] | null {
  const cycle = seasonalCycle(series.period);
  if (!cycle || series.points.length < cycle * 2 + 1) return null;
  const values = series.points.map((point) => point.value);
  if (values.some((value) => value === null)) return null;
  const actual = values as number[];

  let level = actual.slice(0, cycle).reduce((sum, value) => sum + value, 0) / cycle;
  const second = actual.slice(cycle, cycle * 2).reduce((sum, value) => sum + value, 0) / cycle;
  let trend = (second - level) / cycle;
  const seasonal = actual.slice(0, cycle).map((value) => value - level);
  const seasonalMean = seasonal.reduce((sum, value) => sum + value, 0) / cycle;
  for (let index = 0; index < cycle; index++) seasonal[index] -= seasonalMean;

  for (let index = cycle; index < actual.length; index++) {
    const slot = index % cycle;
    const levelNext = alpha * (actual[index] - seasonal[slot]) + (1 - alpha) * (level + trend);
    trend = beta * (levelNext - level) + (1 - beta) * trend;
    seasonal[slot] = gamma * (actual[index] - levelNext) + (1 - gamma) * seasonal[slot];
    level = levelNext;
  }

  const n = series.points.length;
  return futurePoints(series, horizon, (step) => {
    const slot = (n + step) % cycle;
    return level + trend * (step + 1) + seasonal[slot];
  });
}

/** Forecast future periods with a chosen method. */
export function forecast(series: TimeSeries, method: ForecastMethod, horizon = 6): Forecast | null {
  const steps = Math.max(1, Math.min(36, Math.round(horizon)));
  const values = usable(series.points);
  if (!values.length) return null;
  const lastValue = values[values.length - 1].value;

  if (method === 'naive') {
    return { method, horizon: steps, points: futurePoints(series, steps, () => lastValue) };
  }

  if (method === 'seasonal-naive') {
    const cycle = seasonalCycle(series.period) || (series.period === 'week' ? 52 : 1);
    if (series.points.length <= cycle) return null;
    const source = series.points.slice(-cycle);
    if (source.some((point) => point.value === null)) return null;
    return {
      method,
      horizon: steps,
      points: futurePoints(series, steps, (step) => source[step % cycle].value as number),
    };
  }

  if (method === 'trend') {
    const trend = linearTrend(series);
    if (!trend) return null;
    const n = series.points.length;
    return {
      method,
      horizon: steps,
      points: futurePoints(series, steps, (step) => trend.intercept + trend.slope * (n + step)),
    };
  }

  if (method === 'trend-season') {
    const points = trendSeasonForecast(series, steps);
    return points ? { method, horizon: steps, points } : null;
  }

  const points = holtWintersForecast(series, steps);
  return points
    ? { method, horizon: steps, points, parameters: { alpha: 0.3, beta: 0.1, gamma: 0.3 } }
    : null;
}

function metrics(actual: number[], predicted: number[]): { mae: number; rmse: number; mape: number | null } {
  let absolute = 0;
  let squared = 0;
  let percentage = 0;
  let percentageCount = 0;
  for (let index = 0; index < actual.length; index++) {
    const error = actual[index] - predicted[index];
    absolute += Math.abs(error);
    squared += error * error;
    if (actual[index] !== 0) {
      percentage += Math.abs(error / actual[index]);
      percentageCount++;
    }
  }
  return {
    mae: absolute / actual.length,
    rmse: Math.sqrt(squared / actual.length),
    mape: percentageCount ? (percentage / percentageCount) * 100 : null,
  };
}

/**
 * Hold out the last `testSize` periods, fit each method on the remaining rows
 * and score its forecast. Methods that need more history than the training
 * window are skipped.
 */
export function backtest(series: TimeSeries, method: ForecastMethod, testSize = 6): Backtest | null {
  const size = Math.max(2, Math.round(testSize));
  if (series.points.length < size + 3) return null;
  const train: TimeSeries = { ...series, points: series.points.slice(0, series.points.length - size) };
  const test = series.points.slice(series.points.length - size);
  if (test.some((point) => point.value === null)) return null;
  const predicted = forecast(train, method, size);
  if (!predicted) return null;
  const actual = test.map((point) => point.value as number);
  const scores = metrics(actual, predicted.points.map((point) => point.value));
  return { method, n: size, ...scores };
}

export const FORECAST_METHODS: { id: ForecastMethod; label: string }[] = [
  { id: 'naive', label: 'Last value' },
  { id: 'seasonal-naive', label: 'Seasonal last' },
  { id: 'trend', label: 'Linear trend' },
  { id: 'trend-season', label: 'Trend + season' },
  { id: 'holt-winters', label: 'Holt-Winters' },
];

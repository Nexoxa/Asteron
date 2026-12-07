import { describe, expect, it } from 'vitest';
import {
  autocorrelation,
  backtest,
  buildTimeSeries,
  compareSeries,
  detectAnomalies,
  forecast,
  linearTrend,
  movingAverage,
  seasonality,
} from '../src/lib/timeseries';
import type { Row } from '../src/lib/types';

const row = (date: string, value: number): Row => ({ date, value });

function monthly(values: number[], startYear = 2024): Row[] {
  return values.map((value, index) => {
    const month = index % 12;
    const year = startYear + Math.floor(index / 12);
    return row(`${year}-${String(month + 1).padStart(2, '0')}-01`, value);
  });
}

describe('time-series bucketing', () => {
  it('aggregates monthly sums and fills gaps', () => {
    const series = buildTimeSeries(
      [row('2024-01-02', 1), row('2024-01-20', 2), row('2024-02-10', 5), row('2024-04-01', 9)],
      'date',
      'value',
      { period: 'month', aggregation: 'sum' }
    );
    expect(series.points.map((point) => point.label)).toEqual(['2024-01', '2024-02', '2024-03', '2024-04']);
    expect(series.points.map((point) => point.value)).toEqual([3, 5, 0, 9]);
    expect(series.points[0].count).toBe(2);
  });

  it('leaves an average gap empty and computes averages per bucket', () => {
    const series = buildTimeSeries(
      [row('2024-01-02', 2), row('2024-01-20', 4), row('2024-03-01', 10)],
      'date',
      'value',
      { period: 'month', aggregation: 'avg' }
    );
    expect(series.points.map((point) => point.value)).toEqual([3, null, 10]);
  });

  it('supports quarters, years and ISO weeks', () => {
    const quarter = buildTimeSeries(
      [row('2024-01-15', 1), row('2024-02-15', 2), row('2024-04-01', 4)],
      'date',
      'value',
      { period: 'quarter', aggregation: 'sum' }
    );
    expect(quarter.points.map((point) => point.label)).toEqual(['2024 Q1', '2024 Q2']);
    expect(quarter.points.map((point) => point.value)).toEqual([3, 4]);

    const year = buildTimeSeries(
      [row('2023-06-01', 2), row('2024-06-01', 3)],
      'date',
      'value',
      { period: 'year', aggregation: 'sum' }
    );
    expect(year.points.map((point) => point.label)).toEqual(['2023', '2024']);

    const week = buildTimeSeries(
      [row('2024-01-01', 1), row('2024-01-03', 1), row('2024-01-08', 1)],
      'date',
      'value',
      { period: 'week', aggregation: 'sum' }
    );
    expect(week.points.map((point) => point.label)).toEqual(['2024-W01', '2024-W02']);
    expect(week.points.map((point) => point.value)).toEqual([2, 1]);
  });

  it('counts rows and ignores invalid dates', () => {
    const series = buildTimeSeries(
      [row('2024-01-01', 1), row('not a date', 2), row('2024-02-01', 3)],
      'date',
      'value',
      { period: 'month', aggregation: 'count' }
    );
    expect(series.points.map((point) => point.value)).toEqual([1, 1]);
  });

  it('returns an empty series without usable dates', () => {
    expect(buildTimeSeries([row('nope', 1)], 'date', 'value').points).toEqual([]);
  });
});

describe('trend and moving average', () => {
  const series = buildTimeSeries(monthly([1, 3, 5, 7, 9]), 'date', 'value', { period: 'month' });

  it('matches a hand-computed least-squares trend', () => {
    const trend = linearTrend(series);
    expect(trend).not.toBeNull();
    expect(trend!.slope).toBeCloseTo(2, 10);
    expect(trend!.intercept).toBeCloseTo(1, 10);
    expect(trend!.r2).toBeCloseTo(1, 10);
    expect(trend!.change).toBeCloseTo(8, 10);
  });

  it('reports a flat trend for a constant series', () => {
    const flat = buildTimeSeries(monthly([5, 5, 5, 5]), 'date', 'value', { period: 'month' });
    const trend = linearTrend(flat);
    expect(trend!.slope).toBe(0);
    expect(trend!.r2).toBe(1);
  });

  it('computes a trailing moving average', () => {
    const average = movingAverage(series, 3);
    expect(average.slice(0, 2)).toEqual([null, null]);
    expect(average[2]).toBeCloseTo(3, 10);
    expect(average[3]).toBeCloseTo(5, 10);
    expect(average[4]).toBeCloseTo(7, 10);
  });

  it('returns no trend for a single point', () => {
    const single = buildTimeSeries([row('2024-01-01', 1)], 'date', 'value');
    expect(linearTrend(single)).toBeNull();
  });
});

describe('seasonality and autocorrelation', () => {
  const pattern = [1, 2, 1, 0, -1, -3, -3, -1, 0, 1, 2, 1];
  const values = Array.from({ length: 36 }, (_, index) => 10 + 2 * index + pattern[index % 12]);
  const series = buildTimeSeries(monthly(values), 'date', 'value', { period: 'month' });

  it('recovers an additive monthly pattern', () => {
    const seasonal = seasonality(series);
    expect(seasonal).not.toBeNull();
    expect(seasonal!.cycle).toBe(12);
    expect(seasonal!.strength).toBeGreaterThan(0.99);
    seasonal!.indices.forEach((value, index) => expect(value).toBeCloseTo(pattern[index], 8));
  });

  it('does not claim seasonality for an annual series', () => {
    const annual = buildTimeSeries(
      [row('2020-01-01', 1), row('2021-01-01', 2), row('2022-01-01', 3)],
      'date',
      'value',
      { period: 'year' }
    );
    expect(seasonality(annual)).toBeNull();
  });

  it('reports strong lag-one autocorrelation for a smooth trend', () => {
    const acf = autocorrelation(series, 3);
    expect(acf).toHaveLength(3);
    expect(acf[0].correlation).toBeGreaterThan(0.9);
    expect(acf[0].n).toBe(35);
  });

  it('reports zero autocorrelation for a constant series', () => {
    const flat = buildTimeSeries(monthly([4, 4, 4, 4, 4]), 'date', 'value');
    expect(autocorrelation(flat, 2).every((entry) => entry.correlation === 0)).toBe(true);
  });
});

describe('anomaly detection and comparisons', () => {
  const values = [10, 10, 10, 10, 10, 10, 10, 10, 40, 10, 10, 10];
  const series = buildTimeSeries(monthly(values), 'date', 'value', { period: 'month' });

  it('flags a spike against the trailing window', () => {
    const anomalies = detectAnomalies(series, 6, 2.5);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0].index).toBe(8);
    expect(anomalies[0].direction).toBe('above');
    expect(anomalies[0].expected).toBeCloseTo(10, 10);
    expect(anomalies[0].z).toBeGreaterThan(2.5);
  });

  it('compares the latest, previous and year-ago periods', () => {
    const year = buildTimeSeries(monthly([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 2, 3, 4]), 'date', 'value');
    const comparison = compareSeries(year);
    expect(comparison.latest!.value).toBe(4);
    expect(comparison.previous!.value).toBe(3);
    expect(comparison.change).toBe(1);
    expect(comparison.changePct).toBeCloseTo(33.3333, 3);
    expect(comparison.yearAgo!.value).toBe(3);
    expect(comparison.yearChange).toBe(1);
    expect(comparison.best!.value).toBe(12);
    expect(comparison.worst!.value).toBe(1);
  });
});

describe('forecasting and backtesting', () => {
  const linear = buildTimeSeries(monthly([1, 3, 5, 7, 9, 11]), 'date', 'value');
  const seasonalValues = Array.from({ length: 24 }, (_, index) => 10 + (index % 12));
  const seasonal = buildTimeSeries(monthly(seasonalValues), 'date', 'value');
  const pattern = [1, 2, 1, 0, -1, -3, -3, -1, 0, 1, 2, 1];
  const trendSeasonValues = Array.from({ length: 36 }, (_, index) => 10 + 0.5 * index + pattern[index % 12]);
  const trendSeason = buildTimeSeries(monthly(trendSeasonValues), 'date', 'value');

  it('forecasts a naive last value', () => {
    const result = forecast(linear, 'naive', 2);
    expect(result!.points.map((point) => point.value)).toEqual([11, 11]);
    expect(result!.points.map((point) => point.label)).toEqual(['2024-07', '2024-08']);
  });

  it('forecasts a linear trend', () => {
    const result = forecast(linear, 'trend', 2);
    expect(result!.points.map((point) => point.value)).toEqual([13, 15]);
  });

  it('repeats the last seasonal cycle', () => {
    const result = forecast(seasonal, 'seasonal-naive', 3);
    expect(result!.points.map((point) => point.value)).toEqual([10, 11, 12]);
  });

  it('adds the seasonal pattern to the trend', () => {
    const result = forecast(trendSeason, 'trend-season', 3);
    expect(result).not.toBeNull();
    expect(result!.points[0].value).toBeCloseTo(29, 1);
    expect(result!.points[1].value).toBeCloseTo(30.5, 1);
    expect(result!.points[2].value).toBeCloseTo(30, 1);
  });

  it('forecasts a constant series with Holt-Winters', () => {
    const flat = buildTimeSeries(monthly(Array.from({ length: 30 }, () => 7)), 'date', 'value');
    const result = forecast(flat, 'holt-winters', 3);
    expect(result).not.toBeNull();
    expect(result!.points.map((point) => point.value)).toEqual([7, 7, 7]);
    expect(result!.parameters).toEqual({ alpha: 0.3, beta: 0.1, gamma: 0.3 });
  });

  it('scores a rolling holdout with hand-computed metrics', () => {
    const values = Array.from({ length: 18 }, (_, index) => index + 1);
    const series = buildTimeSeries(monthly(values), 'date', 'value');
    const result = backtest(series, 'naive', 3);
    expect(result).not.toBeNull();
    expect(result!.mae).toBeCloseTo(2, 10);
    expect(result!.rmse).toBeCloseTo(Math.sqrt(14 / 3), 10);
    expect(result!.mape).toBeCloseTo(((1 / 16) * 100 + (2 / 17) * 100 + (3 / 18) * 100) / 3, 8);
  });

  it('skips methods without enough history', () => {
    const short = buildTimeSeries(monthly([1, 2, 3, 4]), 'date', 'value');
    expect(backtest(short, 'holt-winters', 2)).toBeNull();
  });
});

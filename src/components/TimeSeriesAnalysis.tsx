import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { numericColumns } from '../lib/stats';
import {
  FORECAST_METHODS,
  autocorrelation,
  backtest,
  buildTimeSeries,
  compareSeries,
  detectAnomalies,
  forecast,
  linearTrend,
  movingAverage,
  seasonality,
  type Forecast,
  type ForecastMethod,
  type TimeAggregation,
  type TimePeriod,
  type TimeSeries,
} from '../lib/timeseries';

type Props = { rows: Row[]; columns: Column[] };

const PERIODS: { id: TimePeriod; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
];

const AGGREGATIONS: { id: TimeAggregation; label: string }[] = [
  { id: 'sum', label: 'Sum' },
  { id: 'avg', label: 'Average' },
  { id: 'count', label: 'Count' },
  { id: 'min', label: 'Minimum' },
  { id: 'max', label: 'Maximum' },
];

const WINDOWS = [3, 6, 12];
const HORIZONS = [3, 6, 12];

function num(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function signed(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${num(value, digits)}`;
}

function axis(value: number): string {
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  }
  return num(value, 0);
}

function pct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${num(value, 1)}%`;
}

function SeriesChart({
  series,
  average,
  prediction,
  anomalies,
}: {
  series: TimeSeries;
  average: (number | null)[];
  prediction: Forecast | null;
  anomalies: { index: number; value: number; z: number; label: string }[];
}) {
  const points = series.points;
  const forecastPoints = prediction?.points ?? [];
  const values = [
    ...points.map((point) => point.value),
    ...average,
    ...forecastPoints.map((point) => point.value),
  ].filter((value): value is number => value !== null && Number.isFinite(value));
  if (!values.length) return <div className="stat-empty-note">No values to plot.</div>;

  const width = 300;
  const height = 158;
  const pad = 22;
  const total = points.length + forecastPoints.length;
  const low = Math.min(0, ...values);
  const high = Math.max(...values);
  const x = (index: number) => pad + ((width - pad * 2) * index) / Math.max(1, total - 1);
  const y = (value: number) => height - pad - ((value - low) / (high - low || 1)) * (height - pad * 2);
  const buildPath = (seriesValues: (number | null)[], start = 0) => {
    let path = '';
    let drawing = false;
    seriesValues.forEach((value, index) => {
      if (value === null || !Number.isFinite(value)) {
        drawing = false;
        return;
      }
      path += `${drawing ? 'L' : 'M'}${x(start + index).toFixed(1)},${y(value).toFixed(1)}`;
      drawing = true;
    });
    return path;
  };
  const forecastPath = forecastPoints.length && values.length
    ? [
        `M${x(points.length - 1).toFixed(1)},${y((points[points.length - 1].value ?? forecastPoints[0].value)).toFixed(1)}`,
        ...forecastPoints.map((point, index) => `L${x(points.length + index).toFixed(1)},${y(point.value).toFixed(1)}`),
      ].join(' ')
    : '';

  const labels = [
    points[0],
    points[Math.floor((points.length - 1) / 2)],
    points[points.length - 1],
    forecastPoints[forecastPoints.length - 1],
  ].filter((point): point is NonNullable<typeof point> => Boolean(point));
  const uniqueLabels = labels.filter((point, index, all) => all.findIndex((entry) => entry.key === point.key) === index);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${series.valueColumn} over ${series.dateColumn} with moving average and forecast`}>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#d5dbe1" />
      <line x1={pad} x2={pad} y1={pad} y2={height - pad} stroke="#d5dbe1" />
      {[low, (low + high) / 2, high].map((tick, index) => (
        <g key={index}>
          <line x1={pad} x2={width - pad} y1={y(tick)} y2={y(tick)} stroke="#eef2f5" />
          <text x={pad - 4} y={y(tick) + 3} fontSize={8} fill="#8a939d" textAnchor="end">{axis(tick)}</text>
        </g>
      ))}
      <path d={buildPath(points.map((point) => point.value))} fill="none" stroke="#2ba3ae" strokeWidth={2} />
      <path d={buildPath(average)} fill="none" stroke="#7a838f" strokeWidth={1.2} strokeDasharray="4 3" />
      {forecastPath && <path d={forecastPath} fill="none" stroke="#b03a2e" strokeWidth={1.6} strokeDasharray="5 3" />}
      {anomalies.map((anomaly) => (
        <circle key={anomaly.label + anomaly.index} cx={x(anomaly.index)} cy={y(anomaly.value)} r={3} fill="#b03a2e" fillOpacity={0.85}>
          <title>{`${anomaly.label}: ${num(anomaly.value)} · z ${num(anomaly.z, 2)}`}</title>
        </circle>
      ))}
      {uniqueLabels.map((point, index) => (
        <text
          key={point.key}
          x={x(points.findIndex((entry) => entry.key === point.key) >= 0 ? points.findIndex((entry) => entry.key === point.key) : points.length + forecastPoints.findIndex((entry) => entry.key === point.key))}
          y={height - 6}
          fontSize={8}
          fill="#7a838f"
          textAnchor={index === 0 ? 'start' : index === uniqueLabels.length - 1 ? 'end' : 'middle'}
        >
          {point.label}
        </text>
      ))}
    </svg>
  );
}

export default function TimeSeriesAnalysis({ rows, columns }: Props) {
  const dates = useMemo(() => columns.filter((column) => column.type === 'date').map((column) => column.name), [columns]);
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const [dateColumn, setDateColumn] = useState('');
  const [valueColumn, setValueColumn] = useState('');
  const [period, setPeriod] = useState<TimePeriod>('month');
  const [aggregation, setAggregation] = useState<TimeAggregation>('sum');
  const [window, setWindow] = useState(6);
  const [horizon, setHorizon] = useState(6);
  const [method, setMethod] = useState<ForecastMethod>('trend-season');

  const activeDate = dates.includes(dateColumn) ? dateColumn : dates[0] ?? '';
  const activeValue = numeric.includes(valueColumn) ? valueColumn : numeric[0] ?? '';

  const series = useMemo<TimeSeries | null>(() => {
    if (!activeDate || !activeValue) return null;
    return buildTimeSeries(rows, activeDate, activeValue, { period, aggregation });
  }, [rows, activeDate, activeValue, period, aggregation]);

  const model = useMemo(() => {
    if (!series || series.points.length < 2) return null;
    const trend = linearTrend(series);
    const seasonal = seasonality(series);
    const anomalies = detectAnomalies(series, window, 2.5);
    const average = movingAverage(series, window);
    const comparison = compareSeries(series);
    const acf = autocorrelation(series, Math.min(12, Math.max(3, seasonal?.cycle ?? 6)));
    const estimates = FORECAST_METHODS.map((entry) => forecast(series, entry.id, horizon)).filter(
      (entry): entry is Forecast => entry !== null
    );
    const selected = forecast(series, method, horizon);
    const testSize = Math.max(3, Math.min(horizon, Math.floor(series.points.length / 4)));
    const scores = FORECAST_METHODS.map((entry) => backtest(series, entry.id, testSize)).filter(
      (entry): entry is NonNullable<typeof entry> => entry !== null
    );
    const best = scores.length ? scores.reduce((winner, entry) => (entry.rmse < winner.rmse ? entry : winner)) : null;
    return { trend, seasonal, anomalies, average, comparison, acf, estimates, selected, scores, best };
  }, [series, window, horizon, method]);

  if (!dates.length || !numeric.length) {
    return (
      <section className="stat-timeseries" aria-label="Time-series analysis">
        <div className="stat-heading">Time series</div>
        <div className="stat-empty-note">
          Time-series analysis needs a date column and a numeric measure. Add both to this dataset to explore trends,
          seasonality and forecasts.
        </div>
      </section>
    );
  }

  if (!series || !series.points.length || !model) {
    return (
      <section className="stat-timeseries" aria-label="Time-series analysis">
        <div className="stat-heading">Time series</div>
        <div className="stat-empty-note">No rows with a valid date and numeric value in the current scope.</div>
      </section>
    );
  }

  const latest = model.comparison.latest;
  const trend = model.trend;
  const bestId = model.best?.method;
  const priorLabel = period === 'day' ? 'week ago' : 'year ago';
  const bestLabel = bestId ? FORECAST_METHODS.find((entry) => entry.id === bestId)?.label : null;

  return (
    <section className="stat-timeseries" aria-label="Time-series analysis">
      <div className="stat-heading">Time series</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Date column</span>
          <select value={activeDate} onChange={(event) => setDateColumn(event.target.value)} aria-label="Time-series date column">
            {dates.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Measure</span>
          <select value={activeValue} onChange={(event) => setValueColumn(event.target.value)} aria-label="Time-series measure">
            {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Period</span>
          <select value={period} onChange={(event) => setPeriod(event.target.value as TimePeriod)} aria-label="Time-series period">
            {PERIODS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Aggregation</span>
          <select value={aggregation} onChange={(event) => setAggregation(event.target.value as TimeAggregation)} aria-label="Time-series aggregation">
            {AGGREGATIONS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Moving window</span>
          <select value={window} onChange={(event) => setWindow(Number(event.target.value))} aria-label="Moving average window">
            {WINDOWS.map((value) => <option key={value} value={value}>{value} periods</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Forecast horizon</span>
          <select value={horizon} onChange={(event) => setHorizon(Number(event.target.value))} aria-label="Forecast horizon">
            {HORIZONS.map((value) => <option key={value} value={value}>{value} periods</option>)}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Forecast method</span>
          <select value={method} onChange={(event) => setMethod(event.target.value as ForecastMethod)} aria-label="Forecast method">
            {FORECAST_METHODS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
      </div>

      <div className="stat-grid stat-timeseries-fit">
        <div className="stat-cell"><span className="stat-label">Periods</span><span className="stat-value">{series.points.length.toLocaleString()}</span></div>
        <div className="stat-cell"><span className="stat-label">Latest</span><span className="stat-value">{num(latest?.value)}</span></div>
        <div className="stat-cell"><span className="stat-label">Trend / period</span><span className="stat-value">{signed(trend?.slope ?? null)}</span></div>
        <div className="stat-cell"><span className="stat-label">Trend R²</span><span className="stat-value">{num(trend?.r2, 3)}</span></div>
        <div className="stat-cell"><span className="stat-label">Seasonality</span><span className="stat-value">{model.seasonal ? `${Math.round(model.seasonal.strength * 100)}%` : '—'}</span></div>
        <div className="stat-cell"><span className="stat-label">Anomalies</span><span className="stat-value">{model.anomalies.length.toLocaleString()}</span></div>
      </div>

      <div className="stat-compare">
        <span>
          Change {signed(model.comparison.change)} ({pct(model.comparison.changePct)}) vs previous period
          {model.comparison.yearAgo && <> · {priorLabel} {signed(model.comparison.yearChange)} ({pct(model.comparison.yearChangePct)})</>}
        </span>
        <span>
          Best {model.comparison.best?.label ?? '—'} {num(model.comparison.best?.value)} · worst {model.comparison.worst?.label ?? '—'} {num(model.comparison.worst?.value)}
        </span>
        <span className="muted">Mean {num(model.comparison.mean)} · median {num(model.comparison.median)} · sd {num(model.comparison.sd)}</span>
      </div>

      <figure className="stat-chart stat-timeseries-chart">
        <figcaption>
          {series.dateColumn} · {aggregation.toUpperCase()}({series.valueColumn}) · actual, {window}-period average and {method.replace('-', ' ')} forecast
        </figcaption>
        <SeriesChart series={series} average={model.average} prediction={model.selected} anomalies={model.anomalies} />
      </figure>

      <div className="stat-heading">Forecast</div>
      {model.selected ? (
        <>
          <div className="stat-fit-note">
            {FORECAST_METHODS.find((entry) => entry.id === method)?.label} · next {model.selected.points.length} periods
            {model.selected.parameters && (
              <> · α {num(model.selected.parameters.alpha, 2)} · β {num(model.selected.parameters.beta, 2)} · γ {num(model.selected.parameters.gamma, 2)}</>
            )}
          </div>
          <table className="stat-test-table stat-timeseries-forecast">
            <thead><tr><th>Period</th><th>Forecast</th></tr></thead>
            <tbody>
              {model.selected.points.slice(0, 6).map((point) => (
                <tr key={point.key}><th>{point.label}</th><td>{num(point.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <div className="stat-empty-note">This method needs more history than the current scope provides.</div>
      )}

      <div className="stat-heading">Forecast comparison</div>
      {model.scores.length ? (
        <>
          <table className="stat-test-table stat-timeseries-backtest">
            <thead><tr><th>Method</th><th>RMSE</th><th>MAE</th><th>MAPE</th></tr></thead>
            <tbody>
              {model.scores.map((score) => {
                const label = FORECAST_METHODS.find((entry) => entry.id === score.method)?.label ?? score.method;
                return (
                  <tr key={score.method} className={score.method === bestId ? 'stat-timeseries-best' : ''}>
                    <th title={label}>{label}{score.method === bestId ? ' ★' : ''}</th>
                    <td>{num(score.rmse)}</td>
                    <td>{num(score.mae)}</td>
                    <td>{score.mape === null ? '—' : `${num(score.mape, 1)}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="stat-fit-note">
            Holdout: last {model.scores[0]?.n ?? 0} periods · best {bestLabel ?? '—'} by RMSE. Lower is better.
          </div>
        </>
      ) : (
        <div className="stat-empty-note">Not enough history to compare forecasts; try a longer date range.</div>
      )}

      <div className="stat-heading">Seasonality</div>
      {model.seasonal ? (
        <>
          <div className="ts-season-grid">
            {model.seasonal.labels.map((label, index) => (
              <div className="ts-season-cell" key={label}>
                <span>{label}</span>
                <strong>{signed(model.seasonal!.indices[index], 0)}</strong>
              </div>
            ))}
          </div>
          <div className="stat-fit-note">
            Additive index after removing the linear trend · {Math.round(model.seasonal.strength * 100)}% of detrended variance explained.
          </div>
        </>
      ) : (
        <div className="stat-empty-note">
          {period === 'week' || period === 'year'
            ? 'Seasonality is reported for daily, monthly and quarterly series.'
            : 'At least two full seasonal cycles are needed.'}
        </div>
      )}

      <div className="stat-heading">Historical pattern</div>
      <div className="ts-acf">
        {model.acf.map((entry) => (
          <span key={entry.lag} title={`${entry.n} paired observations`}>
            lag {entry.lag} <strong>{entry.correlation.toFixed(2)}</strong>
          </span>
        ))}
      </div>
      <div className="stat-fit-note">Autocorrelation of the aggregated series; values near ±1 indicate repeating structure.</div>

      <div className="stat-heading">Anomalies</div>
      {model.anomalies.length ? (
        <ul className="ts-anomalies">
          {model.anomalies.slice(0, 6).map((anomaly) => (
            <li key={anomaly.key}>
              <span>{anomaly.label}</span>
              <strong>{num(anomaly.value)}</strong>
              <span className="muted">expected {num(anomaly.expected)} · z {signed(anomaly.z)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="stat-empty-note">No values exceed 2.5 standard deviations from the trailing {window}-period window.</div>
      )}

      <div className="fp-note">
        Rows are bucketed by the chosen period from the current filters; gaps are zero for sums and counts and blank for
        averages and extrema. The trend is an ordinary least-squares line over period index, seasonality is an additive
        monthly, quarterly or weekday index after detrending, and anomalies compare each value with the preceding window.
        Forecasts are fit locally: last value, last season, linear trend, trend plus seasonal index, or additive Holt-Winters.
        The comparison table holds out the final periods and scores each method, so it measures forecast accuracy rather
        than in-sample fit. Nothing leaves the workspace.
      </div>
    </section>
  );
}

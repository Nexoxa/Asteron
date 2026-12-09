import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import {
  compareFits,
  failurePattern,
  failureRates,
  findReliabilityColumns,
  fitExponential,
  fitWeibull,
  kaplanMeier,
  reliabilityObservations,
  reliabilityPrediction,
  riskBasedMaintenance,
  weibullAt,
  weibullPlot,
  type ReliabilityColumns,
  type TimeUnit,
} from '../lib/reliability';

type Props = {
  rows: Row[];
  columns: Column[];
};

const UNIT_SHORT: Record<TimeUnit, string> = { hours: 'h', days: 'd', cycles: 'cycles' };

function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Number(value.toFixed(digits));
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return safe.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

const PATTERN_CLASS: Record<string, string> = {
  'wear-out': 'pattern-wear',
  infant: 'pattern-infant',
  random: 'pattern-random',
  mixed: 'pattern-mixed',
  insufficient: 'pattern-insufficient',
};

export default function ReliabilityAnalysis({ rows, columns }: Props) {
  const guess = useMemo(() => findReliabilityColumns(columns), [columns]);
  const [assetOverride, setAssetOverride] = useState<string | null>(null);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [failureOverride, setFailureOverride] = useState<string | null>(null);
  const [durationOverride, setDurationOverride] = useState<string | null>(null);
  const [downtimeOverride, setDowntimeOverride] = useState<string | null>(null);
  const [criticalityOverride, setCriticalityOverride] = useState<string | null>(null);
  const [asOfOverride, setAsOfOverride] = useState<string | null>(null);
  const [horizonInput, setHorizonInput] = useState('');

  const used: ReliabilityColumns = {
    asset: assetOverride ?? guess.asset,
    date: dateOverride ?? guess.date,
    failure: failureOverride ?? guess.failure,
    duration: durationOverride ?? guess.duration,
    downtime: downtimeOverride ?? guess.downtime,
    criticality: criticalityOverride ?? guess.criticality,
  };

  const latestDate = useMemo(() => {
    if (!used.date) return '';
    return rows.reduce((latest, row) => {
      const text = String(row[used.date] ?? '').slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(text) && text > latest ? text : latest;
    }, '');
  }, [rows, used.date]);

  const asOf = asOfOverride ?? latestDate;
  const extraction = useMemo(
    () => reliabilityObservations(rows, used, asOf),
    [rows, used.asset, used.date, used.failure, used.duration, used.downtime, used.criticality, asOf]
  );
  const observations = extraction.observations;

  const model = useMemo(() => {
    const spells = observations.map(({ time, failed }) => ({ time, failed }));
    const weibull = fitWeibull(spells);
    const exponential = fitExponential(spells);
    return {
      weibull,
      exponential,
      choice: compareFits(weibull, exponential),
      survival: kaplanMeier(spells),
      rates: failureRates(observations),
      predictionBase: { failures: spells.filter((spell) => spell.failed).length },
    };
  }, [observations]);

  const pattern = useMemo(() => failurePattern(model.weibull), [model.weibull]);
  const plot = useMemo(() => weibullPlot(observations, model.weibull), [observations, model.weibull]);

  const defaultHorizon = model.weibull
    ? Math.max(1, Math.round(model.weibull.b10))
    : extraction.unit === 'days'
      ? 30
      : 500;
  const typedHorizon = Number(horizonInput);
  const horizon = horizonInput.trim() !== '' && Number.isFinite(typedHorizon) && typedHorizon > 0 ? typedHorizon : defaultHorizon;

  const prediction = useMemo(
    () => reliabilityPrediction(observations, horizon, model.weibull),
    [observations, horizon, model.weibull]
  );
  const risk = useMemo(
    () => riskBasedMaintenance({ observations, fit: model.weibull, horizon }),
    [observations, model.weibull, horizon]
  );

  const unit = extraction.unit;
  const unitShort = UNIT_SHORT[unit];
  const failures = model.predictionBase.failures;
  const censored = observations.length - failures;
  const exposure = observations.reduce((total, observation) => total + observation.time, 0);
  const mtbf = failures ? exposure / failures : null;
  const atHorizon = model.weibull ? weibullAt(model.weibull, horizon) : null;

  const columnSelect = (
    label: string,
    value: string,
    setter: (next: string) => void,
    options: string[],
    noneLabel = 'Auto'
  ) => (
    <label className="stat-prob-field" key={label}>
      <span>{label}</span>
      <select value={value} onChange={(event) => setter(event.target.value)} aria-label={`Reliability ${label.toLowerCase()} column`}>
        <option value="">{noneLabel}</option>
        {options.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </label>
  );

  const allNames = columns.map((column) => column.name);
  const numberNames = columns.filter((column) => column.type === 'number').map((column) => column.name);
  const dateNames = columns.filter((column) => column.type === 'date').map((column) => column.name);

  const bounds = useMemo(() => {
    if (plot.points.length < 2) return null;
    const xs = plot.points.map((point) => point.x);
    const ys = plot.points.map((point) => point.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys, ...(plot.line ?? []).map((point) => point.y));
    const y1 = Math.max(...ys, ...(plot.line ?? []).map((point) => point.y));
    const px = (x: number) => 28 + ((x - x0) / (x1 - x0 || 1)) * 250;
    const py = (y: number) => 132 - ((y - y0) / (y1 - y0 || 1)) * 108;
    return { x0, x1, y0, y1, px, py };
  }, [plot]);

  const survivalRows = model.survival.points.length > 10 ? model.survival.points.slice(0, 10) : model.survival.points;

  return (
    <section className="reliability-analysis" aria-label="Reliability engineering">
      <div className="stat-heading">Reliability engineering</div>
      <div className="stat-empty-note">
        Time-to-failure spells, a right-censored Weibull fit, Kaplan–Meier survival, failure rates, lifetime estimates
        and a risk-based maintenance ranking for the current scope. Everything is computed locally; no CMMS, historian
        or telemetry service is called.
      </div>

      <div className="spatial-fields">
        {columnSelect('Equipment', used.asset, setAssetOverride, allNames)}
        {columnSelect('Date', used.date, setDateOverride, dateNames)}
        {columnSelect('Failure flag', used.failure, setFailureOverride, allNames)}
        {columnSelect('Time to failure', used.duration, setDurationOverride, numberNames)}
        {columnSelect('Downtime / consequence', used.downtime, setDowntimeOverride, numberNames)}
        {columnSelect('Criticality', used.criticality, setCriticalityOverride, allNames)}
      </div>

      {!used.duration && !used.date ? (
        <div className="data-empty">
          Choose a recorded time-to-failure column, or a date and failure flag to build inter-failure intervals.
        </div>
      ) : !observations.length ? (
        <div className="data-empty">
          {rows.length
            ? 'No usable spells in the current scope. Check the time-to-failure values, or the date and failure columns.'
            : 'There are no rows in the current statistics scope.'}
        </div>
      ) : (
        <>
          <div className="stat-empty-note">
            {extraction.mode === 'durations'
              ? `${observations.length.toLocaleString()} recorded spells in ${unit}.`
              : `Inter-failure intervals in days, plus the censored time to the reference date.`}
            {extraction.skipped > 0 && ` ${extraction.skipped.toLocaleString()} row${extraction.skipped === 1 ? '' : 's'} skipped for a missing, zero or unreadable time.`}
          </div>

          <div className="stat-grid reliability-summary">
            <div className="stat-cell"><span className="stat-label">Spells</span><span className="stat-value">{observations.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Failures</span><span className="stat-value">{failures.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Censored</span><span className="stat-value">{censored.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">MTBF</span><span className="stat-value">{mtbf === null ? '—' : `${fmt(mtbf)} ${unitShort}`}</span></div>
            <div className="stat-cell"><span className="stat-label">Weibull shape</span><span className="stat-value">{model.weibull ? fmt(model.weibull.shape, 2) : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Weibull scale</span><span className="stat-value">{model.weibull ? `${fmt(model.weibull.scale)} ${unitShort}` : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">B10 life</span><span className="stat-value">{model.weibull ? `${fmt(model.weibull.b10)} ${unitShort}` : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Median life</span><span className="stat-value">{model.weibull ? `${fmt(model.weibull.median)} ${unitShort}` : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Reliability at horizon</span><span className="stat-value">{atHorizon ? pct(atHorizon.reliability) : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Expected failures</span><span className="stat-value">{prediction.expectedFailures === null ? '—' : fmt(prediction.expectedFailures, 2)}</span></div>
            <div className="stat-cell"><span className="stat-label">Pattern</span><span className="stat-value">{pattern.label}</span></div>
          </div>

          <div className="stat-heading">Weibull analysis</div>
          <div className="reliability-card">
            <div className="reliability-card-head">
              <span className={`pattern-badge ${PATTERN_CLASS[pattern.pattern] ?? 'pattern-insufficient'}`}>{pattern.label}</span>
              <span className="muted">{model.weibull ? `${model.weibull.failures.toLocaleString()} failures · ${model.weibull.censored.toLocaleString()} censored` : 'No fit'}</span>
            </div>
            <div className="spatial-pattern-line">{pattern.detail}</div>
            {model.weibull ? (
              <div className="reliability-figures">
                <span>Shape β <strong>{fmt(model.weibull.shape, 3)}</strong></span>
                <span>95% CI <strong>{model.weibull.shapeCi ? `${fmt(model.weibull.shapeCi.low, 2)}–${fmt(model.weibull.shapeCi.high, 2)}` : '—'}</strong></span>
                <span>Scale η <strong>{fmt(model.weibull.scale)} {unitShort}</strong></span>
                <span>Mean life <strong>{fmt(model.weibull.mean)} {unitShort}</strong></span>
                <span>B10 <strong>{fmt(model.weibull.b10)} {unitShort}</strong></span>
                <span>Median <strong>{fmt(model.weibull.median)} {unitShort}</strong></span>
              </div>
            ) : (
              <div className="stat-empty-note">
                At least two failures with different times are needed for a Weibull fit. Survival and rates still use the
                observed spells.
              </div>
            )}
            {model.choice.delta !== null && model.weibull && model.exponential && (
              <div className="spatial-pattern-line">
                AIC: Weibull {fmt(model.weibull.aic, 1)} vs exponential {fmt(model.exponential.aic, 1)} ·{' '}
                {model.choice.better === 'weibull'
                  ? 'Weibull fits better'
                  : model.choice.better === 'exponential'
                    ? 'exponential fits better'
                    : 'both fit equally'} (difference {fmt(Math.abs(model.choice.delta), 1)}).
              </div>
            )}
          </div>

          {bounds && (
            <figure className="stat-chart reliability-chart">
              <figcaption>Weibull probability plot · {plot.points.length.toLocaleString()} failures</figcaption>
              <svg viewBox="0 0 300 150" role="img" aria-label="Weibull probability plot with fitted line">
                <line x1={28} x2={278} y1={132} y2={132} stroke="#d5dbe1" />
                <line x1={28} x2={28} y1={24} y2={132} stroke="#d5dbe1" />
                {plot.line && (
                  <path
                    d={`M${bounds.px(plot.line[0].x).toFixed(1)},${bounds.py(plot.line[0].y).toFixed(1)} L${bounds.px(plot.line[1].x).toFixed(1)},${bounds.py(plot.line[1].y).toFixed(1)}`}
                    fill="none"
                    stroke="#b03a2e"
                    strokeWidth={1.3}
                    strokeDasharray="4 3"
                  />
                )}
                {plot.points.map((point, index) => (
                  <circle key={index} cx={bounds.px(point.x)} cy={bounds.py(point.y)} r={1.7} fill="#2ba3ae" fillOpacity={0.7} />
                ))}
                <text x={28} y={144} fontSize={8} fill="#7a838f">{fmt(Math.exp(bounds.x0))} {unitShort}</text>
                <text x={278} y={144} fontSize={8} fill="#7a838f" textAnchor="end">{fmt(Math.exp(bounds.x1))} {unitShort}</text>
                <text x={4} y={20} fontSize={8} fill="#7a838f">ln(−ln(1−F))</text>
              </svg>
            </figure>
          )}

          <div className="stat-heading">Survival · Kaplan–Meier</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>As of</span>
              <input
                type="date"
                value={asOf}
                onChange={(event) => setAsOfOverride(event.target.value)}
                aria-label="Reliability reference date"
                disabled={extraction.mode === 'durations'}
              />
            </label>
            <label className="stat-prob-field">
              <span>Horizon ({unitShort})</span>
              <input
                type="number"
                min="1"
                step="any"
                value={horizonInput}
                placeholder={String(defaultHorizon)}
                onChange={(event) => setHorizonInput(event.target.value)}
                aria-label="Reliability horizon"
              />
            </label>
          </div>
          <div className="spatial-pattern-line">
            Median survival {model.survival.median === null ? 'not reached' : `${fmt(model.survival.median)} ${unitShort}`} ·{' '}
            R({fmt(horizon)} {unitShort}) {atHorizon ? pct(atHorizon.reliability) : '—'} · expected failures in the horizon{' '}
            {prediction.expectedFailures === null ? '—' : fmt(prediction.expectedFailures, 2)}.
          </div>
          {!survivalRows.length ? (
            <div className="stat-empty-note">No survival steps: the observed spells contain no failures.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Kaplan-Meier survival estimates">
                <thead>
                  <tr><th>Time</th><th>At risk</th><th>Failures</th><th>Survival</th><th>95% CI</th></tr>
                </thead>
                <tbody>
                  {survivalRows.map((point) => (
                    <tr key={point.time}>
                      <td>{fmt(point.time)} {unitShort}</td>
                      <td>{point.atRisk}</td>
                      <td>{point.failures}</td>
                      <td>{pct(point.survival)}</td>
                      <td>{pct(point.low)}–{pct(point.high)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="stat-heading">Failure-rate analysis</div>
          <div className="spatial-table-wrap">
            <table className="stat-test-table spatial-table" aria-label="Failure rate and MTBF by equipment">
              <thead>
                <tr><th>Equipment</th><th>Spells</th><th>Failures</th><th>Exposure</th><th>Per 1,000 {unitShort}</th><th>MTBF</th></tr>
              </thead>
              <tbody>
                {model.rates.slice(0, 10).map((rate) => (
                  <tr key={rate.asset}>
                    <td title={rate.asset}>{rate.asset}</td>
                    <td>{rate.observations}</td>
                    <td>{rate.failures}</td>
                    <td>{fmt(rate.exposure)} {unitShort}</td>
                    <td>{rate.ratePer1000 === null ? '—' : fmt(rate.ratePer1000, 2)}</td>
                    <td>{rate.mtbf === null ? '—' : `${fmt(rate.mtbf)} ${unitShort}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="stat-heading">Risk-based maintenance</div>
          {!risk.length ? (
            <div className="stat-empty-note">Enter a horizon above zero to rank equipment by risk.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Risk-based maintenance ranking">
                <thead>
                  <tr><th>Equipment</th><th>Risk</th><th>Band</th><th>P(fail)</th><th>Expected</th><th>Consequence</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {risk.slice(0, 10).map((entry) => (
                    <tr key={entry.asset} className={entry.band === 'high' ? 'priority-critical' : ''}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{entry.score}</td>
                      <td>
                        <span className={`priority-badge priority-${entry.band === 'high' ? 'critical' : entry.band === 'medium' ? 'high' : 'normal'}`}>
                          {entry.band}
                        </span>
                      </td>
                      <td>{pct(entry.probability)}</td>
                      <td>{entry.expectedFailures === null ? '—' : fmt(entry.expectedFailures, 2)}</td>
                      <td>{entry.consequence === null ? '—' : `${fmt(entry.consequence, 0)} min`}</td>
                      <td title={entry.action}>{entry.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="fp-note">
            Spells come from the recorded time-to-failure column, or from the gaps between dated failures plus a
            right-censored tail to the reference date; zero-length gaps are dropped. The Weibull shape and scale are
            maximum-likelihood estimates over failed and censored spells, the shape interval is a profile-likelihood
            interval, and B10 is the time at 10% expected failures. Survival is Kaplan–Meier with Greenwood standard
            errors. Rates divide failures by observed exposure, and MTBF is exposure over failures. Risk multiplies the
            chance of a failure in the horizon by mean downtime per failure; the probability uses the asset MTBF under an
            exponential assumption, falls back to the fleet Weibull fit, and the 0–100 score is a ranking heuristic, not
            a probability. Condition-based and CMMS failure-code data remain integration-backed.
          </div>
        </>
      )}
    </section>
  );
}

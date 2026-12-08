import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import {
  abnormalReadings,
  conditionPercentiles,
  conditionReadings,
  equipmentHealth,
  extractMaintenanceRecords,
  failureForecast,
  findMaintenanceColumns,
  machineDegradation,
  maintenancePriorities,
  maintenanceTrend,
} from '../lib/maintenance';

type Props = {
  rows: Row[];
  columns: Column[];
};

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

function duration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  if (minutes >= 1440) return `${(minutes / 1440).toLocaleString('en-US', { maximumFractionDigits: 1 })} d`;
  if (minutes >= 60) return `${(minutes / 60).toLocaleString('en-US', { maximumFractionDigits: 1 })} h`;
  return `${Math.round(minutes).toLocaleString('en-US')} min`;
}

const BAND_LABEL: Record<string, string> = {
  critical: 'Critical',
  high: 'High',
  watch: 'Watch',
  normal: 'Normal',
};

export default function MaintenanceAnalysis({ rows, columns }: Props) {
  const guess = useMemo(() => findMaintenanceColumns(columns), [columns]);
  const [assetOverride, setAssetOverride] = useState<string | null>(null);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [failureOverride, setFailureOverride] = useState<string | null>(null);
  const [downtimeOverride, setDowntimeOverride] = useState<string | null>(null);
  const [valueOverride, setValueOverride] = useState<string | null>(null);
  const [criticalityOverride, setCriticalityOverride] = useState<string | null>(null);
  const [asOfOverride, setAsOfOverride] = useState<string | null>(null);
  const [horizon, setHorizon] = useState('30');
  const [warningOverride, setWarningOverride] = useState<string | null>(null);
  const [criticalOverride, setCriticalOverride] = useState<string | null>(null);
  const [degradingDirection, setDegradingDirection] = useState<'falling' | 'rising'>('falling');
  const [trendUnit, setTrendUnit] = useState<'month' | 'week'>('month');

  const columnsUsed = {
    asset: assetOverride ?? guess.asset,
    date: dateOverride ?? guess.date,
    failure: failureOverride ?? guess.failure,
    downtime: downtimeOverride ?? guess.downtime,
    value: valueOverride ?? guess.value,
    criticality: criticalityOverride ?? guess.criticality,
  };

  const extraction = useMemo(() => extractMaintenanceRecords(rows, columnsUsed), [
    rows,
    columnsUsed.asset,
    columnsUsed.date,
    columnsUsed.failure,
    columnsUsed.downtime,
    columnsUsed.value,
    columnsUsed.criticality,
  ]);
  const records = extraction.records;

  const latestDate = useMemo(() => {
    const dates = records.map((record) => record.date).sort();
    return dates[dates.length - 1] ?? new Date().toISOString().slice(0, 10);
  }, [records]);
  const asOf = asOfOverride ?? latestDate;

  const health = useMemo(() => equipmentHealth(records, asOf), [records, asOf]);
  const trend = useMemo(() => maintenanceTrend(records, trendUnit), [records, trendUnit]);
  const degradation = useMemo(() => machineDegradation(records), [records]);
  const abnormal = useMemo(() => abnormalReadings(records), [records]);
  const forecast = useMemo(
    () => failureForecast(records, asOf, Number(horizon) || 0),
    [records, asOf, horizon]
  );
  const percentiles = useMemo(() => conditionPercentiles(records), [records]);
  const warning = warningOverride ?? (percentiles.p90 === null ? '0' : String(percentiles.p90));
  const critical = criticalOverride ?? (percentiles.p95 === null ? '0' : String(percentiles.p95));
  const conditions = useMemo(
    () => conditionReadings(records, Number(warning) || 0, Number(critical) || 0),
    [records, warning, critical]
  );
  const priorities = useMemo(
    () => maintenancePriorities({ health, forecast, degradation, conditions }),
    [health, forecast, degradation, conditions]
  );

  const failures = records.filter((record) => record.failed).length;
  const downtime = records.reduce((total, record) => total + (record.downtimeMin ?? 0), 0);
  const availability = health.length
    ? health.reduce((total, entry) => total + (entry.availability ?? 0), 0) / health.length
    : null;
  const degrading = degradation.filter((entry) => entry.direction === degradingDirection).length;
  const overdue = forecast.filter((entry) => entry.overdue).length;
  const criticalConditions = conditions.filter((entry) => entry.band === 'critical').length;
  const elevated = priorities.filter((entry) => entry.band === 'critical' || entry.band === 'high').length;

  const recentTrend = useMemo(() => {
    if (trend.length < 2) return null;
    const half = Math.max(1, Math.floor(trend.length / 2));
    const earlier = trend.slice(0, half);
    const recent = trend.slice(-half);
    const mean = (list: typeof trend) => list.reduce((total, period) => total + period.failures, 0) / list.length;
    return { earlier: mean(earlier), recent: mean(recent) };
  }, [trend]);

  const columnSelect = (
    label: string,
    value: string,
    setter: (next: string) => void,
    options: string[],
    noneLabel = 'Auto'
  ) => (
    <label className="stat-prob-field" key={label}>
      <span>{label}</span>
      <select value={value} onChange={(event) => setter(event.target.value)} aria-label={`Maintenance ${label.toLowerCase()} column`}>
        <option value="">{noneLabel}</option>
        {options.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </label>
  );

  const allNames = columns.map((column) => column.name);
  const numberNames = columns.filter((column) => column.type === 'number').map((column) => column.name);

  return (
    <section className="maintenance-analysis" aria-label="Predictive maintenance">
      <div className="stat-heading">Predictive maintenance</div>
      <div className="stat-empty-note">
        Equipment health, condition, degradation, failure intervals and a transparent priority score for the current
        scope. All figures are computed locally from the loaded events; nothing is sent to a maintenance service.
      </div>

      <div className="spatial-fields">
        {columnSelect('Equipment', columnsUsed.asset, setAssetOverride, allNames)}
        {columnSelect('Date', columnsUsed.date, setDateOverride, columns.filter((column) => column.type === 'date').map((column) => column.name))}
        {columnSelect('Failure flag', columnsUsed.failure, setFailureOverride, allNames)}
        {columnSelect('Downtime', columnsUsed.downtime, setDowntimeOverride, numberNames)}
        {columnSelect('Condition measure', columnsUsed.value, setValueOverride, numberNames)}
        {columnSelect('Criticality', columnsUsed.criticality, setCriticalityOverride, allNames)}
      </div>

      {!columnsUsed.date ? (
        <div className="data-empty">
          Choose the event date column. Health, trend and failure forecasts are computed over time, so a dated table is
          required.
        </div>
      ) : !records.length ? (
        <div className="data-empty">
          {rows.length
            ? 'No rows in the current scope have a readable date for maintenance analysis.'
            : 'There are no rows in the current statistics scope.'}
        </div>
      ) : (
        <>
          {extraction.skipped > 0 && (
            <div className="stat-empty-note">
              {extraction.skipped.toLocaleString()} row{extraction.skipped === 1 ? '' : 's'} skipped for a missing or
              unreadable date.
            </div>
          )}

          <div className="stat-grid maintenance-summary">
            <div className="stat-cell"><span className="stat-label">Equipment</span><span className="stat-value">{health.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Events</span><span className="stat-value">{records.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Failures</span><span className="stat-value">{failures.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Downtime</span><span className="stat-value">{duration(downtime)}</span></div>
            <div className="stat-cell"><span className="stat-label">Availability</span><span className="stat-value">{pct(availability)}</span></div>
            <div className="stat-cell"><span className="stat-label">Overdue</span><span className="stat-value">{overdue.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Degrading</span><span className="stat-value">{degrading.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Abnormal readings</span><span className="stat-value">{abnormal.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Condition alerts</span><span className="stat-value">{criticalConditions.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">High priority</span><span className="stat-value">{elevated.toLocaleString()}</span></div>
          </div>

          <div className="stat-heading">Maintenance priority</div>
          {!columnsUsed.failure ? (
            <div className="stat-empty-note">
              Choose the failure flag column to score equipment. Without it, events are still counted but no failure
              history exists.
            </div>
          ) : priorities.length ? (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Maintenance priority ranking">
                <thead>
                  <tr><th>Equipment</th><th>Score</th><th>Band</th><th>Why</th></tr>
                </thead>
                <tbody>
                  {priorities.slice(0, 10).map((entry) => (
                    <tr key={entry.asset} className={`priority-${entry.band}`}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{entry.score}</td>
                      <td><span className={`priority-badge priority-${entry.band}`}>{BAND_LABEL[entry.band]}</span></td>
                      <td title={entry.reasons.join(' · ')}>{entry.reasons.join(' · ') || 'No elevated signal'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="stat-empty-note">No equipment to rank in this scope.</div>
          )}

          <div className="stat-heading">Equipment health</div>
          <div className="spatial-table-wrap">
            <table className="stat-test-table spatial-table" aria-label="Equipment health by asset">
              <thead>
                <tr><th>Equipment</th><th>Events</th><th>Failures</th><th>MTBF</th><th>MTTR</th><th>Availability</th><th>Last failure</th><th>Since</th></tr>
              </thead>
              <tbody>
                {health.slice(0, 12).map((entry) => (
                  <tr key={entry.asset}>
                    <td title={entry.asset}>{entry.asset}</td>
                    <td>{entry.events.toLocaleString()}</td>
                    <td>{entry.failures.toLocaleString()}</td>
                    <td>{entry.mtbfDays === null ? '—' : `${fmt(entry.mtbfDays)} d`}</td>
                    <td>{duration(entry.mttrMin)}</td>
                    <td>{pct(entry.availability)}</td>
                    <td>{entry.lastFailure ?? '—'}</td>
                    <td>{entry.daysSinceLastFailure === null ? '—' : `${entry.daysSinceLastFailure} d`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="stat-heading">Maintenance trend</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>Bucket</span>
              <select value={trendUnit} onChange={(event) => setTrendUnit(event.target.value === 'week' ? 'week' : 'month')} aria-label="Maintenance trend bucket">
                <option value="month">Month</option>
                <option value="week">Week</option>
              </select>
            </label>
          </div>
          <div className="spatial-table-wrap">
            <table className="stat-test-table spatial-table" aria-label="Maintenance volume and failure rate over time">
              <thead>
                <tr><th>Period</th><th>Events</th><th>Failures</th><th>Failure rate</th><th>Downtime</th></tr>
              </thead>
              <tbody>
                {trend.slice(-12).map((period) => (
                  <tr key={period.key}>
                    <td>{period.key}</td>
                    <td>{period.events.toLocaleString()}</td>
                    <td>{period.failures.toLocaleString()}</td>
                    <td>{pct(period.failureRate)}</td>
                    <td>{duration(period.downtimeMin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recentTrend && (
            <div className="spatial-pattern-line">
              Mean failures per {trendUnit}: {fmt(recentTrend.earlier)} earlier vs {fmt(recentTrend.recent)} in the most
              recent half · {recentTrend.recent > recentTrend.earlier ? 'worsening' : recentTrend.recent < recentTrend.earlier ? 'improving' : 'flat'}.
            </div>
          )}

          <div className="stat-heading">Machine degradation</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>Degrading when the measure is</span>
              <select
                value={degradingDirection}
                onChange={(event) => setDegradingDirection(event.target.value === 'rising' ? 'rising' : 'falling')}
                aria-label="Maintenance degrading direction"
              >
                <option value="falling">Falling (yield, quality, efficiency)</option>
                <option value="rising">Rising (cycle time, vibration)</option>
              </select>
            </label>
          </div>
          {!columnsUsed.value ? (
            <div className="stat-empty-note">Choose a condition measure such as yield, cycle time or vibration to fit per-machine trends.</div>
          ) : !degradation.length ? (
            <div className="stat-empty-note">At least three numeric readings per machine are needed for a degradation trend.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Machine condition trend">
                <thead>
                  <tr><th>Equipment</th><th>Readings</th><th>First → last</th><th>Fitted change</th><th>Slope / event</th><th>Direction</th></tr>
                </thead>
                <tbody>
                  {degradation.slice(0, 10).map((entry) => (
                    <tr key={entry.asset} className={entry.direction === degradingDirection ? 'degradation-flag' : ''}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{entry.readings}</td>
                      <td>{fmt(entry.firstValue)} → {fmt(entry.lastValue)}</td>
                      <td>{entry.changePct === null ? '—' : `${entry.changePct > 0 ? '+' : ''}${fmt(entry.changePct)}%`}</td>
                      <td>{fmt(entry.slopePerEvent, 3)}</td>
                      <td>{entry.direction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="stat-heading">Abnormal equipment behaviour</div>
          {!abnormal.length ? (
            <div className="stat-empty-note">
              No reading is beyond 3.2 robust standard deviations (median/MAD) in this scope, or there are fewer than
              five readings.
            </div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Abnormal condition readings">
                <thead>
                  <tr><th>Equipment</th><th>Date</th><th>Reading</th><th>Robust z</th></tr>
                </thead>
                <tbody>
                  {abnormal.slice(0, 8).map((entry) => (
                    <tr key={`${entry.id}-${entry.date}`}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{entry.date}</td>
                      <td>{fmt(entry.value)}</td>
                      <td>{entry.z > 0 ? '+' : ''}{fmt(entry.z)} ({entry.direction})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="stat-heading">Failure forecast</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>As of</span>
              <input type="date" value={asOf} onChange={(event) => setAsOfOverride(event.target.value)} aria-label="Maintenance reference date" />
            </label>
            <label className="stat-prob-field">
              <span>Horizon (days)</span>
              <input type="number" min="0" step="1" value={horizon} onChange={(event) => setHorizon(event.target.value)} aria-label="Maintenance forecast horizon in days" />
            </label>
          </div>
          {!forecast.length ? (
            <div className="stat-empty-note">
              Two or more failures per machine are needed to estimate an interval. Use Model development for a fitted
              failure model when enough labelled history exists.
            </div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Estimated next failure by equipment">
                <thead>
                  <tr><th>Equipment</th><th>Failures</th><th>Mean interval</th><th>Next due</th><th>Due in</th><th>Status</th><th>Confidence</th></tr>
                </thead>
                <tbody>
                  {forecast.slice(0, 10).map((entry) => (
                    <tr key={entry.asset} className={entry.overdue ? 'degradation-flag' : ''}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{entry.failures}</td>
                      <td>{fmt(entry.meanIntervalDays)} d</td>
                      <td>{entry.nextDue}</td>
                      <td>{entry.dueInDays} d</td>
                      <td>{entry.overdue ? 'Overdue' : entry.withinHorizon ? 'Due soon' : 'OK'}</td>
                      <td>{entry.confidence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="stat-heading">Condition monitoring</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>Warning at</span>
              <input type="number" step="any" value={warning} onChange={(event) => setWarningOverride(event.target.value)} aria-label="Maintenance condition warning limit" />
            </label>
            <label className="stat-prob-field">
              <span>Critical at</span>
              <input type="number" step="any" value={critical} onChange={(event) => setCriticalOverride(event.target.value)} aria-label="Maintenance condition critical limit" />
            </label>
          </div>
          {!conditions.length ? (
            <div className="stat-empty-note">Choose a condition measure to compare the latest reading per machine with the limits.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Latest condition reading per equipment">
                <thead>
                  <tr><th>Equipment</th><th>Latest reading</th><th>Date</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {conditions.slice(0, 10).map((entry) => (
                    <tr key={entry.asset} className={entry.band === 'critical' ? 'degradation-flag' : ''}>
                      <td title={entry.asset}>{entry.asset}</td>
                      <td>{fmt(entry.value)}</td>
                      <td>{entry.date}</td>
                      <td><span className={`priority-badge condition-${entry.band}`}>{entry.band}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="fp-note">
            Health uses the observed window between the first and last event in scope: MTBF is the mean interval between
            failures, MTTR the mean repair downtime, and availability is observed time minus downtime over observed time.
            The priority score adds normalised failure frequency and mean repair downtime to due/overdue forecasts,
            condition trend and criticality; it is a transparent heuristic, not a probability. Condition limits compare
            the latest reading per machine with warning and critical values (higher is worse) and start from the 90th and
            95th percentiles. Abnormal readings use a median/MAD robust z-score above 3.2. Failure forecasts extrapolate
            the mean inter-failure interval; use Model development, Supervised or the model registry for a fitted failure
            model, and keep live condition feeds integration-backed.
          </div>
        </>
      )}
    </section>
  );
}

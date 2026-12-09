import { useMemo, useState, type ChangeEvent } from 'react';
import type { Column, Row } from '../lib/types';
import WellSpacing from './WellSpacing';
import {
  drillingSummary,
  energySummary,
  energyTrend,
  findEnergyColumns,
  productionOpportunities,
  reservoirPoints,
  reservoirSummary,
  wellPerformance,
  type EnergyColumns,
} from '../lib/energy';

type Props = {
  rows: Row[];
  columns: Column[];
};

const FORMATION_COLORS = ['#2ba3ae', '#c25a4a', '#2f5fa8', '#b7791f', '#6b4c9a', '#3d7a4f'];

function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function money(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `$${fmt(value, 0)}`;
}

function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

function signed(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}`;
}

const STATUS_CLASS: Record<string, string> = {
  underperforming: 'energy-status-under',
  'on trend': 'energy-status-on',
  outperforming: 'energy-status-over',
};

export default function EnergyAnalysis({ rows, columns }: Props) {
  const guess = useMemo(() => findEnergyColumns(columns), [columns]);
  const hasEnergyGuess = Boolean(guess.oil || guess.energy || guess.well);
  const [overrides, setOverrides] = useState<Partial<EnergyColumns>>({});
  const used: EnergyColumns = { ...guess, ...overrides };

  const set = (key: keyof EnergyColumns) => (event: ChangeEvent<HTMLSelectElement>) =>
    setOverrides((previous) => ({ ...previous, [key]: event.target.value }));

  const numericNames = useMemo(() => columns.filter((column) => column.type === 'number').map((column) => column.name), [columns]);
  const textNames = useMemo(() => columns.filter((column) => column.type !== 'number').map((column) => column.name), [columns]);
  const dateNames = useMemo(() => columns.filter((column) => column.type === 'date').map((column) => column.name), [columns]);

  const profiles = useMemo(() => wellPerformance(rows, used), [rows, used.well, used.oil, used.gas, used.water, used.energy, used.tariff, used.date, used.facility, used.formation, used.reservoirPressure, used.latitude, used.longitude]);
  const summary = useMemo(() => energySummary(rows, used), [rows, used.date, used.well, used.facility, used.oil, used.energy, used.tariff]);
  const trend = useMemo(() => energyTrend(rows, used), [rows, used.date, used.well, used.oil, used.energy, used.tariff]);
  const drilling = useMemo(() => drillingSummary(rows, used), [rows, used.well, used.depth, used.rop, used.drillingDays]);
  const reservoir = useMemo(() => reservoirSummary(rows, used), [rows, used.well, used.formation, used.depth, used.reservoirPressure, used.oil]);
  const points = useMemo(() => reservoirPoints(rows, used), [rows, used.well, used.formation, used.depth, used.reservoirPressure, used.date, used.latitude, used.longitude]);
  const opportunities = useMemo(() => productionOpportunities(profiles), [profiles]);

  const totals = useMemo(() => {
    const oil = rows.reduce((total, row) => {
      const value = used.oil ? Number(row[used.oil]) : 0;
      return total + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0);
    const oilCount = rows.filter((row) => {
      const value = used.oil ? Number(row[used.oil]) : 0;
      return Number.isFinite(value) && value > 0;
    }).length;
    const water = rows.reduce((total, row) => {
      const value = used.water ? Number(row[used.water]) : 0;
      return total + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0);
    return { avgOil: oilCount ? oil / oilCount : null, waterCut: oil + water > 0 ? water / (oil + water) : null };
  }, [rows, used.oil, used.water]);

  const latestTrend = trend.slice(-12);
  const formationColor = useMemo(() => {
    const names = Array.from(new Set(points.map((point) => point.formation)));
    return new Map(names.map((name, index) => [name, FORMATION_COLORS[index % FORMATION_COLORS.length]]));
  }, [points]);

  const scatter = useMemo(() => {
    if (points.length < 2) return null;
    const depths = points.map((point) => point.depth);
    const pressures = points.map((point) => point.pressure);
    const x0 = Math.min(...depths);
    const x1 = Math.max(...depths);
    const y0 = Math.min(...pressures);
    const y1 = Math.max(...pressures);
    const width = 300;
    const height = 150;
    const pad = { l: 46, r: 10, t: 10, b: 18 };
    const px = (value: number) => pad.l + ((value - x0) / (x1 - x0 || 1)) * (width - pad.l - pad.r);
    const py = (value: number) => height - pad.b - ((value - y0) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
    return { points, width, height, pad, x0, x1, y0, y1, px, py };
  }, [points]);

  const select = (label: string, key: keyof EnergyColumns, options: string[], placeholder = 'None') => (
    <label className="stat-prob-field" key={key}>
      <span>{label}</span>
      <select value={used[key]} onChange={set(key)} aria-label={`Energy ${label.toLowerCase()} column`}>
        <option value="">{placeholder}</option>
        {options.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </label>
  );

  const controls = (
    <>
      <div className="spatial-fields">
        {select('Date', 'date', dateNames)}
        {select('Well', 'well', textNames)}
        {select('Facility', 'facility', textNames)}
        {select('Formation', 'formation', textNames)}
        {select('Oil rate', 'oil', numericNames)}
        {select('Gas rate', 'gas', numericNames)}
        {select('Water rate', 'water', numericNames)}
        {select('Energy', 'energy', numericNames)}
        {select('Tariff', 'tariff', numericNames, 'No cost')}
      </div>
      <div className="spatial-fields">
        {select('Depth', 'depth', numericNames)}
        {select('ROP', 'rop', numericNames)}
        {select('Drilling days', 'drillingDays', numericNames)}
        {select('Reservoir pressure', 'reservoirPressure', numericNames)}
        {select('Latitude', 'latitude', numericNames)}
        {select('Longitude', 'longitude', numericNames)}
      </div>
    </>
  );

  return (
    <section className="energy-analysis" aria-label="Energy analytics">
      <div className="stat-heading">Energy analytics</div>
      <div className="stat-empty-note">
        Well performance and decline, production opportunities, energy consumption and intensity, drilling, reservoirs
        and well locations for the current scope. All figures are computed locally; no SCADA, historian or accounting
        service is called.
      </div>

      {hasEnergyGuess ? (
        controls
      ) : (
        <>
          <div className="stat-empty-note">
            No oil, gas, energy or well columns found in this dataset. Load a production or energy table, or map the
            columns manually.
          </div>
          <details className="energy-setup">
            <summary>Map columns manually</summary>
            {controls}
          </details>
        </>
      )}

      {!used.oil && !used.energy ? (
        <>
          <div className="data-empty">
            Choose an oil rate or energy column. The workspace needs one production or consumption measure to analyse.
          </div>
          <WellSpacing rows={rows} columns={used} />
        </>
      ) : (
        <>
          <div className="stat-grid energy-summary">
            <div className="stat-cell"><span className="stat-label">Wells</span><span className="stat-value">{summary ? summary.wells.toLocaleString() : profiles.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Months</span><span className="stat-value">{summary ? summary.months.toLocaleString() : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Avg oil</span><span className="stat-value">{totals.avgOil === null ? '—' : `${fmt(totals.avgOil)} bbl/d`}</span></div>
            <div className="stat-cell"><span className="stat-label">Water cut</span><span className="stat-value">{totals.waterCut === null ? '—' : pct(totals.waterCut * 100)}</span></div>
            <div className="stat-cell"><span className="stat-label">Energy</span><span className="stat-value">{summary ? `${fmt(summary.totalKwh, 0)} kWh` : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Energy cost</span><span className="stat-value">{summary && used.tariff ? money(summary.totalCost) : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">kWh / bbl</span><span className="stat-value">{summary ? fmt(summary.kwhPerBbl, 2) : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Peak month</span><span className="stat-value">{summary?.peakMonth ?? '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Underperforming</span><span className="stat-value">{opportunities.underperforming.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Lost bbl / month</span><span className="stat-value">{opportunities.underperforming ? fmt(opportunities.totalBblPerMonth, 0) : '—'}</span></div>
          </div>

          <div className="stat-heading">Well performance and decline</div>
          {!used.well || !used.oil ? (
            <div className="stat-empty-note">Choose the well and oil rate columns to fit per-well decline curves.</div>
          ) : !profiles.length ? (
            <div className="stat-empty-note">No well has two or more months with a readable oil rate.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Well performance and decline">
                <thead>
                  <tr><th>Well</th><th>Oil bbl/d</th><th>Water cut</th><th>Decline %/mo</th><th>R²</th><th>Gap</th><th>Status</th><th>12-mo rate</th><th>Cumulative bbl</th><th>kWh/bbl</th></tr>
                </thead>
                <tbody>
                  {profiles.slice(0, 10).map((profile) => (
                    <tr key={profile.well} className={profile.status === 'underperforming' ? 'degradation-flag' : ''}>
                      <td title={profile.well}>{profile.well}</td>
                      <td>{fmt(profile.avgOil)}</td>
                      <td>{profile.waterCut === null ? '—' : pct(profile.waterCut * 100)}</td>
                      <td>{profile.declineMonthlyPct === null ? '—' : `${profile.declineMonthlyPct.toFixed(2)}%`}</td>
                      <td>{profile.declineR2 === null ? '—' : profile.declineR2.toFixed(2)}</td>
                      <td>{profile.gapPct === null ? '—' : `${signed(profile.gapPct)}%`}</td>
                      <td><span className={`energy-status ${STATUS_CLASS[profile.status]}`}>{profile.status}</span></td>
                      <td>{profile.forecastNext12 === null ? '—' : fmt(profile.forecastNext12)}</td>
                      <td>{fmt(profile.cumulativeOil, 0)}</td>
                      <td>{fmt(profile.energyPerBbl, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {profiles.length > 10 && <div className="stat-empty-note">Showing the top 10 of {profiles.length} wells by oil rate.</div>}

          <div className="stat-heading">Production optimisation</div>
          {!opportunities.opportunities.length ? (
            <div className="stat-empty-note">
              No well is more than 10% below its fitted decline in the most recent quarter. That is the first place to look
              for lost production.
            </div>
          ) : (
            <>
              <div className="spatial-pattern-line">
                {opportunities.underperforming} well{opportunities.underperforming === 1 ? '' : 's'} below trend · about{' '}
                <strong>{fmt(opportunities.totalBblPerMonth, 0)} bbl/month</strong> of lost production ·{' '}
                {opportunities.onTrend} on trend · {opportunities.outperforming} outperforming.
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Production opportunities">
                  <thead>
                    <tr><th>Well</th><th>Facility</th><th>Gap</th><th>Actual bbl/d</th><th>Predicted bbl/d</th><th>Lost bbl/mo</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {opportunities.opportunities.slice(0, 8).map((entry) => (
                      <tr key={entry.well} className="degradation-flag">
                        <td title={entry.well}>{entry.well}</td>
                        <td title={entry.facility}>{entry.facility}</td>
                        <td>{signed(entry.gapPct)}%</td>
                        <td>{fmt(entry.actualOil)}</td>
                        <td>{fmt(entry.predictedOil)}</td>
                        <td>{fmt(entry.opportunityBblPerMonth, 0)}</td>
                        <td title={entry.action}>{entry.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="stat-heading">Energy consumption</div>
          {!summary ? (
            <div className="stat-empty-note">Choose a dated table with an energy column to monitor consumption.</div>
          ) : (
            <>
              <div className="spatial-pattern-line">
                {fmt(summary.totalKwh, 0)} kWh{used.tariff ? ` · ${money(summary.totalCost)}` : ''} · {fmt(summary.kwhPerBbl, 2)} kWh/bbl ·
                peak {summary.peakMonth ?? '—'} ({fmt(summary.peakKwh, 0)} kWh) · consumption{' '}
                {summary.changePct === null ? '—' : `${signed(summary.changePct)}%`} and intensity{' '}
                {summary.intensityChangePct === null ? '—' : `${signed(summary.intensityChangePct)}%`} in the recent half.
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Energy consumption by month">
                  <thead>
                    <tr><th>Month</th><th>kWh</th><th>Cost</th><th>Oil bbl</th><th>kWh/bbl</th></tr>
                  </thead>
                  <tbody>
                    {latestTrend.map((point) => (
                      <tr key={point.month}>
                        <td>{point.month}</td>
                        <td>{fmt(point.kwh, 0)}</td>
                        <td>{used.tariff ? money(point.cost) : '—'}</td>
                        <td>{fmt(point.oil, 0)}</td>
                        <td>{fmt(point.kwhPerBbl, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Energy by facility">
                  <thead>
                    <tr><th>Facility</th><th>Wells</th><th>kWh</th><th>Share</th><th>Cost</th><th>kWh/bbl</th></tr>
                  </thead>
                  <tbody>
                    {summary.facilities.slice(0, 8).map((facility) => (
                      <tr key={facility.facility}>
                        <td title={facility.facility}>{facility.facility}</td>
                        <td>{facility.wells}</td>
                        <td>{fmt(facility.kwh, 0)}</td>
                        <td>{facility.share === null ? '—' : pct(facility.share * 100)}</td>
                        <td>{used.tariff ? money(facility.cost) : '—'}</td>
                        <td>{fmt(facility.kwhPerBbl, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="stat-heading">Drilling</div>
          {!drilling.length ? (
            <div className="stat-empty-note">Choose the well and depth columns to summarise drilling.</div>
          ) : (
            <div className="spatial-table-wrap">
              <table className="stat-test-table spatial-table" aria-label="Drilling summary by well">
                <thead>
                  <tr><th>Well</th><th>Depth ft</th><th>ROP ft/hr</th><th>Days</th><th>ft/day</th><th>Days / 1,000 ft</th></tr>
                </thead>
                <tbody>
                  {drilling.slice(0, 8).map((entry) => (
                    <tr key={entry.well}>
                      <td title={entry.well}>{entry.well}</td>
                      <td>{fmt(entry.depth, 0)}</td>
                      <td>{entry.rop ? fmt(entry.rop, 0) : '—'}</td>
                      <td>{fmt(entry.days, 1)}</td>
                      <td>{fmt(entry.ftPerDay, 0)}</td>
                      <td>{fmt(entry.daysPer1000Ft, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="stat-heading">Reservoir</div>
          {!reservoir.length ? (
            <div className="stat-empty-note">Choose formation, depth and reservoir pressure columns to summarise reservoirs.</div>
          ) : (
            <>
              {scatter && (
                <figure className="stat-chart energy-scatter">
                  <figcaption>Reservoir pressure against depth · {scatter.points.length} wells</figcaption>
                  <svg viewBox={`0 0 ${scatter.width} ${scatter.height}`} role="img" aria-label="Reservoir pressure against depth">
                    <line x1={scatter.pad.l} x2={scatter.width - scatter.pad.r} y1={scatter.height - scatter.pad.b} y2={scatter.height - scatter.pad.b} stroke="#d5dbe1" />
                    <line x1={scatter.pad.l} x2={scatter.pad.l} y1={scatter.pad.t} y2={scatter.height - scatter.pad.b} stroke="#d5dbe1" />
                    {scatter.points.map((point) => (
                      <circle
                        key={point.well}
                        cx={scatter.px(point.depth)}
                        cy={scatter.py(point.pressure)}
                        r={3.2}
                        fill={formationColor.get(point.formation) ?? '#2ba3ae'}
                        fillOpacity={0.75}
                      >
                        <title>{`${point.well} · ${point.formation} · ${fmt(point.depth, 0)} ft · ${fmt(point.pressure, 0)} psi`}</title>
                      </circle>
                    ))}
                    <text x={scatter.pad.l} y={scatter.height - 5} fontSize={8} fill="#7a838f">{fmt(scatter.x0, 0)} ft</text>
                    <text x={scatter.width - scatter.pad.r} y={scatter.height - 5} fontSize={8} fill="#7a838f" textAnchor="end">{fmt(scatter.x1, 0)} ft</text>
                    <text x={4} y={scatter.pad.t + 7} fontSize={8} fill="#7a838f">{fmt(scatter.y0, 0)} psi</text>
                    <text x={4} y={scatter.height - scatter.pad.b} fontSize={8} fill="#7a838f">{fmt(scatter.y1, 0)} psi</text>
                  </svg>
                </figure>
              )}
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Reservoir summary by formation">
                  <thead>
                    <tr><th>Formation</th><th>Wells</th><th>Pressure psi</th><th>Depth ft</th><th>Gradient psi/ft</th><th>Avg oil bbl/d</th></tr>
                  </thead>
                  <tbody>
                    {reservoir.map((entry) => (
                      <tr key={entry.formation}>
                        <td title={entry.formation}>{entry.formation}</td>
                        <td>{entry.wells}</td>
                        <td>{fmt(entry.pressure, 0)}</td>
                        <td>{fmt(entry.depth, 0)}</td>
                        <td>{fmt(entry.gradient, 3)}</td>
                        <td>{fmt(entry.avgOil)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <WellSpacing rows={rows} columns={used} />

          <div className="fp-note">
            Decline is a log-linear least-squares fit of oil rate against month index over the first 75% of each well's
            months (or all months when there are fewer than twelve). The gap compares the most recent quarter with the
            fitted line; below −10% is underperforming, above +10% outperforming. Lost barrels are the fitted minus actual
            rate times 30 days. Cumulative oil assumes 30 days per monthly row. Energy intensity divides kWh by those
            barrels; cost uses the tariff column when present. Drilling prefers recorded days, then depth over rate of
            penetration. Reservoir pressure and depth are the latest reading per well; the gradient is pressure over depth.
            Spatial well analysis uses the Map and Spatial workspaces from the latitude and longitude columns, and the
            Statistics time-series and process panels cover time-series and sensor analysis. Live SCADA, historian,
            allocation and accounting feeds remain integration-backed.
          </div>
        </>
      )}
    </section>
  );
}

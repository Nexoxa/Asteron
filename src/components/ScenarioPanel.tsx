import { useMemo, useState } from 'react';
import {
  aggregateKpi,
  compareByGroup,
  countAbove,
  delta,
  deltaPct,
  scenarioKpis,
  type KpiAggregation,
  type KpiSpec,
  type ScenarioOp,
  type ScenarioSpec,
} from '../lib/scenario';
import { numericColumns } from '../lib/stats';
import type { Column, Row, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

const AGGREGATIONS: { value: KpiAggregation; label: string }[] = [
  { value: 'sum', label: 'Sum' },
  { value: 'mean', label: 'Average' },
  { value: 'count', label: 'Count' },
  { value: 'min', label: 'Minimum' },
  { value: 'max', label: 'Maximum' },
];

function fmt(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function signed(value: number | null, suffix = ''): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${fmt(value)}${suffix}`;
}

export default function ScenarioPanel({ rows, columns, onTab, onClose }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const categorical = useMemo(() => columns.filter((column) => column.type !== 'number'), [columns]);
  const [driver, setDriver] = useState(() => numeric[0] ?? '');
  const [op, setOp] = useState<ScenarioOp>('multiply');
  const [amountText, setAmountText] = useState('1.1');
  const [kpiColumn, setKpiColumn] = useState(() => numeric[0] ?? '');
  const [aggregation, setAggregation] = useState<KpiAggregation>('sum');
  const [withB, setWithB] = useState(false);
  const [driverB, setDriverB] = useState(() => numeric[0] ?? '');
  const [opB, setOpB] = useState<ScenarioOp>('multiply');
  const [amountBText, setAmountBText] = useState('0.9');
  const [dimension, setDimension] = useState('');
  const [thresholdText, setThresholdText] = useState('');

  const activeDriver = numeric.includes(driver) ? driver : numeric[0] ?? '';
  const activeKpi = numeric.includes(kpiColumn) ? kpiColumn : numeric[0] ?? '';
  const activeDriverB = numeric.includes(driverB) ? driverB : numeric[0] ?? '';
  const amount = Number(amountText);
  const amountB = Number(amountBText);
  const validA = Number.isFinite(amount) && amountText.trim() !== '';
  const validB = Number.isFinite(amountB) && amountBText.trim() !== '';

  const kpi: KpiSpec = { column: activeKpi, aggregation };
  const scenarioA: ScenarioSpec = { column: activeDriver, op, amount };
  const scenarioB: ScenarioSpec | null = withB ? { column: activeDriverB, op: opB, amount: amountB } : null;
  const kpis = useMemo(
    () => scenarioKpis(rows, kpi, scenarioA, scenarioB),
    [rows, activeKpi, aggregation, activeDriver, op, amount, withB, activeDriverB, opB, amountB]
  );
  const grouped = useMemo(
    () => (dimension ? compareByGroup(rows, dimension, kpi, scenarioA, scenarioB) : []),
    [rows, dimension, activeKpi, aggregation, activeDriver, op, amount, withB, activeDriverB, opB, amountB]
  );
  const threshold = Number(thresholdText);
  const hasThreshold = thresholdText.trim() !== '' && Number.isFinite(threshold);
  const above = useMemo(
    () => (hasThreshold
      ? {
          base: countAbove(rows, kpi, threshold, null),
          a: countAbove(rows, kpi, threshold, scenarioA),
          b: scenarioB ? countAbove(rows, kpi, threshold, scenarioB) : null,
        }
      : null),
    [rows, activeKpi, aggregation, threshold, hasThreshold, activeDriver, op, amount, withB, activeDriverB, opB, amountB]
  );

  const labelA = `${activeDriver} ${op === 'multiply' ? '×' : '+'} ${amountText || '—'}`;
  const labelB = `${activeDriverB} ${opB === 'multiply' ? '×' : '+'} ${amountBText || '—'}`;
  const noNumeric = !numeric.length;

  return (
    <aside className="filter-panel data-panel scenario-panel">
      <SideTabs active="whatif" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">What-if</span>
        <span className="fp-count">{rows.length.toLocaleString()} filtered rows</span>
      </div>
      <div className="fp-body">
        {noNumeric ? (
          <div className="data-empty">This dataset has no numeric columns to vary.</div>
        ) : (
          <>
            <div className="spc-row">
              <label className="spc-field">
                <span>Change</span>
                <select value={activeDriver} onChange={(event) => setDriver(event.target.value)} aria-label="Scenario driver">
                  {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="spc-field spc-narrow">
                <span>How</span>
                <select value={op} onChange={(event) => setOp(event.target.value as ScenarioOp)} aria-label="Scenario operation">
                  <option value="multiply">Multiply</option>
                  <option value="add">Add</option>
                </select>
              </label>
              <label className="spc-field spc-narrow">
                <span>By</span>
                <input
                  type="number"
                  step="any"
                  value={amountText}
                  onChange={(event) => setAmountText(event.target.value)}
                  aria-label="Scenario A amount"
                />
              </label>
            </div>

            <div className="spc-row">
              <label className="spc-field">
                <span>Measure</span>
                <select value={activeKpi} onChange={(event) => setKpiColumn(event.target.value)} aria-label="KPI column">
                  {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="spc-field">
                <span>As</span>
                <select value={aggregation} onChange={(event) => setAggregation(event.target.value as KpiAggregation)} aria-label="KPI aggregation">
                  {AGGREGATIONS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
                </select>
              </label>
            </div>

            <label className="spc-check">
              <input type="checkbox" checked={withB} onChange={(event) => setWithB(event.target.checked)} />
              <span>Compare a second scenario</span>
            </label>

            {withB && (
              <div className="spc-row">
                <label className="spc-field">
                  <span>Change</span>
                  <select value={activeDriverB} onChange={(event) => setDriverB(event.target.value)} aria-label="Scenario B driver">
                    {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label className="spc-field spc-narrow">
                  <span>How</span>
                  <select value={opB} onChange={(event) => setOpB(event.target.value as ScenarioOp)} aria-label="Scenario B operation">
                    <option value="multiply">Multiply</option>
                    <option value="add">Add</option>
                  </select>
                </label>
                <label className="spc-field spc-narrow">
                  <span>By</span>
                  <input
                    type="number"
                    step="any"
                    value={amountBText}
                    onChange={(event) => setAmountBText(event.target.value)}
                    aria-label="Scenario B amount"
                  />
                </label>
              </div>
            )}

            {!validA ? (
              <div className="spc-note">Enter a number for scenario A.</div>
            ) : (
              <div className="whatif-cards">
                <div className="whatif-card base">
                  <span>Base</span>
                  <strong>{fmt(kpis.base)}</strong>
                  <em>{aggregation} of {activeKpi}</em>
                </div>
                <div className="whatif-card a">
                  <span>{labelA}</span>
                  <strong>{fmt(kpis.a)}</strong>
                  <em>{signed(delta(kpis.base, kpis.a))} · {signed(deltaPct(kpis.base, kpis.a), '%')}</em>
                </div>
                {withB && scenarioB && validB ? (
                  <div className="whatif-card b">
                    <span>{labelB}</span>
                    <strong>{fmt(kpis.b)}</strong>
                    <em>{signed(delta(kpis.base, kpis.b))} · {signed(deltaPct(kpis.base, kpis.b), '%')}</em>
                  </div>
                ) : null}
              </div>
            )}

            {withB && !validB ? <div className="spc-note">Enter a number for scenario B.</div> : null}

            <div className="spc-row">
              <label className="spc-field">
                <span>Break down by</span>
                <select value={dimension} onChange={(event) => setDimension(event.target.value)} aria-label="Scenario dimension">
                  <option value="">No breakdown</option>
                  {categorical.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
              <label className="spc-field">
                <span>Threshold</span>
                <input
                  type="number"
                  step="any"
                  value={thresholdText}
                  placeholder="optional"
                  onChange={(event) => setThresholdText(event.target.value)}
                  aria-label="Scenario threshold"
                />
              </label>
            </div>

            {above ? (
              <div className="spc-note">
                Rows above {fmt(threshold)}: base {above.base.toLocaleString()} · A {above.a.toLocaleString()}
                {above.b !== null ? ` · B ${above.b.toLocaleString()}` : ''}
              </div>
            ) : null}

            {dimension && grouped.length ? (
              <div className="whatif-table">
                <div className="stat-heading">{activeKpi} by {dimension}</div>
                <div className="whatif-row head">
                  <span>{dimension}</span>
                  <span>Base</span>
                  <span>A</span>
                  {withB ? <span>B</span> : null}
                </div>
                {grouped.map((entry) => (
                  <div className="whatif-row" key={entry.group}>
                    <span title={entry.group}>{entry.group}</span>
                    <span>{fmt(entry.base)}</span>
                    <span>{fmt(entry.a)}</span>
                    {withB ? <span>{fmt(entry.b)}</span> : null}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="fp-note">
              Scenarios are projections over the filtered rows: the source data, charts and saved analysis are unchanged.
              Adjust a driver, measure any numeric column, and compare two settings side by side. Predictive or simulated
              outcomes need an external model and are not included.
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

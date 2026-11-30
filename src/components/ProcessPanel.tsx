import { useEffect, useMemo, useState } from 'react';
import { capability, cChart, individualsChart, pChart, presentValues, ruleSummary, shapeDiagnostics, SUBGROUP_SIZES, uChart, xbarRChart, type ControlChart, type SeriesValue } from '../lib/spc';
import { numericColumns } from '../lib/stats';
import type { Column, Row, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${Math.round(value / 1e5) / 10}M`;
  if (abs >= 1e3) return `${Math.round(value / 100) / 10}k`;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function chartDomain(chart: ControlChart): [number, number] {
  const values = chart.points.map((point) => point.value);
  const lo = Math.min(chart.lcl, chart.center, ...values);
  const hi = Math.max(chart.ucl, chart.center, ...values);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (lo === hi) return [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

function ControlChartSvg({ chart, title, percent = false, precision = 2 }: { chart: ControlChart; title: string; percent?: boolean; precision?: number }) {
  const show = (value: number) => (percent ? `${(value * 100).toFixed(1)}%` : fmt(value, precision));
  const width = 320;
  const height = 132;
  const pad = { l: 44, r: 10, t: 10, b: 16 };
  const pw = width - pad.l - pad.r;
  const ph = height - pad.t - pad.b;
  const [lo, hi] = chartDomain(chart);
  const span = Math.max(1, chart.span);
  const x = (index: number) => pad.l + (span <= 1 ? pw / 2 : (index / (span - 1)) * pw);
  const y = (value: number) => pad.t + ph - ((value - lo) / (hi - lo)) * ph;
  let line = '';
  let previous = -2;
  for (const point of chart.points) {
    line += `${previous === point.index - 1 ? 'L' : 'M'}${x(point.index).toFixed(1)},${y(point.value).toFixed(1)}`;
    previous = point.index;
  }
  const dense = chart.points.length > 90;

  if (!chart.points.length) {
    return <div className="data-empty">No numeric values in the current scope.</div>;
  }

  return (
    <div className="spc-chart-block">
      <div className="spc-chart-title">{title}</div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="spc-chart" role="img" aria-label={title}>
        <rect x={pad.l} y={pad.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        <line x1={pad.l} x2={pad.l + pw} y1={y(chart.center)} y2={y(chart.center)} stroke="#2ba3ae" strokeWidth={1.2} />
        <line x1={pad.l} x2={pad.l + pw} y1={y(chart.ucl)} y2={y(chart.ucl)} stroke="#c25a4a" strokeWidth={1} strokeDasharray="5 4" />
        <line x1={pad.l} x2={pad.l + pw} y1={y(chart.lcl)} y2={y(chart.lcl)} stroke="#c25a4a" strokeWidth={1} strokeDasharray="5 4" />
        <text x={pad.l - 4} y={y(chart.ucl) + 3} textAnchor="end" fontSize={8} fill="#a4553f">UCL {show(chart.ucl)}</text>
        <text x={pad.l - 4} y={y(chart.center) + 3} textAnchor="end" fontSize={8} fill="#2b7f87">{show(chart.center)}</text>
        <text x={pad.l - 4} y={y(chart.lcl) + 3} textAnchor="end" fontSize={8} fill="#a4553f">LCL {show(chart.lcl)}</text>
        <path d={line} fill="none" stroke="#476b78" strokeWidth={1.1} />
        {(dense ? chart.points.filter((point) => point.out) : chart.points).map((point) => (
          <circle
            key={point.index}
            cx={x(point.index)}
            cy={y(point.value)}
            r={point.out ? 2.6 : dense ? 0 : 1.6}
            fill={point.out ? '#c0392b' : '#476b78'}
            opacity={dense && !point.out ? 0 : 1}
          >
            <title>{`Point ${point.index + 1}: ${percent ? `${(point.value * 100).toFixed(2)}%` : fmt(point.value, Math.max(4, precision))}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

const RULE_NAMES = [
  'Beyond 3σ',
  '9 points on one side',
  '6 points trending',
  '14 points alternating',
  '2 of 3 beyond 2σ',
  '4 of 5 beyond 1σ',
  '15 points within 1σ',
  '8 points beyond 1σ',
];

function RuleLine({ chart, label, enabled }: { chart: ControlChart; label: string; enabled: number[] }) {
  const summary = ruleSummary(chart).filter((entry) => enabled.includes(entry.rule));
  if (!summary.length) return null;
  return (
    <div className="spc-note">
      {label}: {summary.map((entry) => `${entry.label} ×${entry.count}`).join(' · ')}
    </div>
  );
}

export default function ProcessPanel({ rows, columns, onTab, onClose }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const categorical = useMemo(() => columns.filter((column) => column.type !== 'number'), [columns]);
  const [column, setColumn] = useState(() => numeric[0] ?? '');
  const [mode, setMode] = useState<'individuals' | 'subgroups' | 'p' | 'c' | 'u'>(() => (numeric.length ? 'individuals' : 'p'));
  const [size, setSize] = useState(5);
  const [defectColumn, setDefectColumn] = useState('');
  const [defectValue, setDefectValue] = useState('');
  const [unitColumn, setUnitColumn] = useState('');
  const [phaseColumn, setPhaseColumn] = useState('');
  const [phase, setPhase] = useState('');
  const [enabledRules, setEnabledRules] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8]);
  const [lslText, setLslText] = useState('');
  const [uslText, setUslText] = useState('');
  const active = numeric.includes(column) ? column : numeric[0] ?? '';
  const defaultDefectColumn = useMemo(() => {
    const named = categorical.find((entry) => /status|result|outcome|defect|quality|pass|fail/i.test(entry.name));
    if (named) return named.name;
    let best = categorical[0]?.name ?? '';
    let bestCount = Infinity;
    for (const entry of categorical) {
      const distinct = new Set(rows.map((row) => String(row[entry.name] ?? ''))).size;
      if (distinct >= 2 && distinct < bestCount) {
        best = entry.name;
        bestCount = distinct;
      }
    }
    return best;
  }, [categorical, rows]);
  const defectCol = categorical.some((entry) => entry.name === defectColumn) ? defectColumn : defaultDefectColumn;
  const defectOptions = useMemo(() => {
    if (!defectCol) return [];
    const seen = new Set<string>();
    for (const row of rows) {
      const value = row[defectCol];
      if (value !== null && value !== undefined && value !== '') seen.add(String(value));
    }
    return Array.from(seen).sort();
  }, [rows, defectCol]);
  useEffect(() => {
    setDefectValue('');
  }, [defectCol]);
  const selectOptions = defectValue && !defectOptions.includes(defectValue) ? [defectValue, ...defectOptions] : defectOptions;
  const activeDefect = selectOptions.includes(defectValue) ? defectValue : selectOptions[0] ?? '';
  const defectSeries = useMemo<SeriesValue[]>(() => {
    if (!defectCol) return [];
    return rows.map((row) => {
      const value = row[defectCol];
      if (value === null || value === undefined || value === '') return null;
      return String(value) === activeDefect ? 1 : 0;
    });
  }, [rows, defectCol, activeDefect]);
  const phaseValues = useMemo(() => {
    if (!phaseColumn) return [];
    const seen = new Set<string>();
    for (const row of rows) {
      const value = row[phaseColumn];
      if (value !== null && value !== undefined && value !== '') seen.add(String(value));
    }
    return Array.from(seen).sort();
  }, [rows, phaseColumn]);
  useEffect(() => {
    setPhase('');
  }, [phaseColumn]);
  const baseSeries = useMemo<SeriesValue[]>(() => {
    if (!active) return [];
    return rows.map((row) => {
      const raw = row[active];
      if (raw === null || raw === undefined || raw === '') return null;
      const value = Number(raw);
      return Number.isFinite(value) ? value : null;
    });
  }, [rows, active]);
  const series = useMemo<SeriesValue[]>(() => {
    if (!phaseColumn || !phase) return baseSeries;
    return baseSeries.map((value, index) => {
      const label = rows[index]?.[phaseColumn];
      return label === null || label === undefined || String(label) !== phase ? null : value;
    });
  }, [baseSeries, rows, phaseColumn, phase]);
  const unitSeries = useMemo<SeriesValue[]>(() => {
    if (!unitColumn || !numeric.includes(unitColumn)) return rows.map(() => 1);
    return rows.map((row) => {
      const raw = row[unitColumn];
      if (raw === null || raw === undefined || raw === '') return null;
      const value = Number(raw);
      return Number.isFinite(value) ? value : null;
    });
  }, [rows, unitColumn, numeric]);
  const present = useMemo(() => presentValues(series), [series]);
  const shape = useMemo(() => shapeDiagnostics(series), [series]);
  const isAttribute = mode === 'p' || mode === 'c' || mode === 'u';
  const phaseSummaries = useMemo(() => {
    if (!phaseColumn || isAttribute) return [];
    return phaseValues.map((label) => {
      const filtered = baseSeries.map((value, index) => {
        const rowLabel = rows[index]?.[phaseColumn];
        return rowLabel !== null && rowLabel !== undefined && String(rowLabel) === label ? value : null;
      });
      const chart = mode === 'subgroups' ? xbarRChart(filtered, size).xbar : individualsChart(filtered).individuals;
      return { label, count: presentValues(filtered).length, center: chart.center, ucl: chart.ucl, lcl: chart.lcl };
    });
  }, [phaseColumn, phaseValues, baseSeries, rows, mode, size]);

  useEffect(() => {
    setLslText('');
    setUslText('');
  }, [active]);

  const individual = useMemo(() => (mode === 'individuals' ? individualsChart(series) : null), [mode, series]);
  const subgroupChart = useMemo(() => (mode === 'subgroups' ? xbarRChart(series, size) : null), [mode, series, size]);
  const attribute = useMemo(() => {
    if (mode === 'p') return pChart(defectSeries, size);
    if (mode === 'c') return cChart(defectSeries, size);
    if (mode === 'u') return uChart(defectSeries, unitSeries, size);
    return null;
  }, [mode, defectSeries, unitSeries, size]);
  const main = individual?.individuals ?? subgroupChart?.xbar ?? attribute?.chart ?? null;
  const rules = main ? ruleSummary(main).filter((entry) => enabledRules.includes(entry.rule)) : [];
  const outCount = main ? main.points.filter((point) => point.out).length : 0;

  const lsl = lslText.trim() === '' || !Number.isFinite(Number(lslText)) ? null : Number(lslText);
  const usl = uslText.trim() === '' || !Number.isFinite(Number(uslText)) ? null : Number(uslText);
  const cap = useMemo(
    () => capability(present, lsl, usl, isAttribute ? null : main?.sigma ?? null),
    [present, lsl, usl, main, isAttribute]
  );
  const sampleCount = isAttribute ? attribute?.inspected ?? 0 : present.length;

  const verdict = !sampleCount
    ? 'No data'
    : outCount || rules.length
      ? 'Out of control'
      : 'In control';
  const defectRate = cap.inSpec === null ? null : (cap.total - cap.inSpec) / Math.max(1, cap.total);

  return (
    <aside className="filter-panel data-panel process-panel">
      <SideTabs active="process" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Process control</span>
        <span className="fp-count">{rows.length.toLocaleString()} filtered rows</span>
      </div>
      <div className="fp-body">
        {!numeric.length && !categorical.length ? (
          <div className="data-empty">This dataset has no numeric or categorical columns to monitor.</div>
        ) : (
          <>
            {isAttribute ? (
              <div className="spc-row">
                <label className="spc-field">
                  <span>Defect column</span>
                  <select value={defectCol} onChange={(event) => setDefectColumn(event.target.value)} aria-label="Defect column">
                    {categorical.length ? categorical.map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>) : <option value="">no categorical columns</option>}
                  </select>
                </label>
                <label className="spc-field">
                  <span>Defective when</span>
                  <select value={activeDefect} onChange={(event) => setDefectValue(event.target.value)} aria-label="Defective value">
                    {selectOptions.length ? selectOptions.map((value) => <option key={value} value={value}>{value}</option>) : <option value="">no values</option>}
                  </select>
                </label>
              </div>
            ) : (
              <label className="spc-field">
                <span>Variable</span>
                <select value={active} onChange={(event) => setColumn(event.target.value)} aria-label="Process column">
                  {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            )}

            {mode === 'u' ? (
              <label className="spc-field">
                <span>Units column (exposure)</span>
                <select value={unitColumn} onChange={(event) => setUnitColumn(event.target.value)} aria-label="Units column">
                  <option value="">1 unit per row</option>
                  {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            ) : null}

            <div className="spc-row">
              <label className="spc-field">
                <span>Chart</span>
                <select value={mode} onChange={(event) => setMode(event.target.value as 'individuals' | 'subgroups' | 'p' | 'c' | 'u')} aria-label="Control chart type">
                  <option value="individuals" disabled={!numeric.length}>Individuals (I-MR)</option>
                  <option value="subgroups" disabled={!numeric.length}>X-bar &amp; R</option>
                  <option value="p" disabled={!categorical.length}>Attribute (p-chart)</option>
                  <option value="c" disabled={!categorical.length}>Attribute (c-chart)</option>
                  <option value="u" disabled={!categorical.length}>Attribute (u-chart)</option>
                </select>
              </label>
              {mode !== 'individuals' && (
                <label className="spc-field spc-narrow">
                  <span>Subgroup</span>
                  <select value={size} onChange={(event) => setSize(Number(event.target.value))} aria-label="Subgroup size">
                    {SUBGROUP_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
            </div>

            {!isAttribute && categorical.length ? (
              <div className="spc-row">
                <label className="spc-field">
                  <span>Phase by</span>
                  <select value={phaseColumn} onChange={(event) => setPhaseColumn(event.target.value)} aria-label="Phase column">
                    <option value="">No phases</option>
                    {categorical.map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
                  </select>
                </label>
                {phaseColumn ? (
                  <label className="spc-field">
                    <span>Limits for</span>
                    <select value={phase} onChange={(event) => setPhase(event.target.value)} aria-label="Phase">
                      <option value="">All rows</option>
                      {phaseValues.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                ) : null}
              </div>
            ) : null}

            {!isAttribute && (
              <div className="spc-row">
                <label className="spc-field">
                  <span>LSL</span>
                  <input type="number" value={lslText} placeholder="optional" onChange={(event) => setLslText(event.target.value)} aria-label="Lower specification limit" />
                </label>
                <label className="spc-field">
                  <span>USL</span>
                  <input type="number" value={uslText} placeholder="optional" onChange={(event) => setUslText(event.target.value)} aria-label="Upper specification limit" />
                </label>
              </div>
            )}

            {individual?.missing ? (
              <div className="spc-note">
                {individual.missing.toLocaleString()} row{individual.missing === 1 ? '' : 's'} without a numeric value omitted; moving ranges and rule windows break at each gap.
              </div>
            ) : null}

            <div className={`spc-status ${verdict === 'In control' ? 'ok' : verdict === 'Out of control' ? 'bad' : ''}`}>
              <strong>{verdict}</strong>
              <span>
                {sampleCount.toLocaleString()} {isAttribute ? (mode === 'u' ? 'units' : 'inspected') : 'values'} · {outCount} beyond limits · {rules.length} rule signal{rules.length === 1 ? '' : 's'}
              </span>
            </div>

            {phaseSummaries.length ? (
              <div className="spc-phases">
                <div className="stat-heading">Phase limits</div>
                {phaseSummaries.map((entry) => (
                  <button
                    type="button"
                    key={entry.label}
                    className={`spc-phase ${phase === entry.label ? 'active' : ''}`}
                    onClick={() => setPhase(phase === entry.label ? '' : entry.label)}
                    aria-pressed={phase === entry.label}
                  >
                    <strong>{entry.label}</strong>
                    <span>{entry.count} pts</span>
                    <span>CL {fmt(entry.center)}</span>
                    <span>UCL {fmt(entry.ucl)} · LCL {fmt(entry.lcl)}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {subgroupChart && (
              <div className="spc-note">
                {subgroupChart.groups} complete subgroup{subgroupChart.groups === 1 ? '' : 's'} of {subgroupChart.size}
                {subgroupChart.missing ? ` · ${subgroupChart.missing.toLocaleString()} missing row${subgroupChart.missing === 1 ? '' : 's'} omitted` : ''}
                {subgroupChart.incomplete ? ` · ${subgroupChart.incomplete} row${subgroupChart.incomplete === 1 ? '' : 's'} in incomplete subgroups unused` : ''}
                {!subgroupChart.missing && !subgroupChart.incomplete ? ' · no rows omitted' : ''}
              </div>
            )}

            {attribute && (
              <div className="spc-note">
                {attribute.defective} defective of {attribute.inspected.toLocaleString()} {mode === 'u' ? 'units' : 'inspected'} ·
                {mode === 'p'
                  ? ` p̄ ${(Number.isFinite(attribute.rate) ? attribute.rate * 100 : 0).toFixed(2)}%`
                  : mode === 'u'
                    ? ` ū ${fmt(attribute.rate, 4)} per unit`
                    : ` c̄ ${fmt(attribute.rate)} per subgroup`}
                {attribute.missing ? ` · ${attribute.missing} unclassified row${attribute.missing === 1 ? '' : 's'} omitted` : ''}
                {attribute.incomplete ? ` · ${attribute.incomplete} row${attribute.incomplete === 1 ? '' : 's'} in incomplete subgroups unused` : ''}
              </div>
            )}

            {individual && <ControlChartSvg chart={individual.individuals} title={`${active} · individuals`} />}
            {individual && <RuleLine chart={individual.movingRange} label="Moving range signals" enabled={enabledRules} />}
            {individual && <ControlChartSvg chart={individual.movingRange} title={`${active} · moving range`} />}
            {subgroupChart && <ControlChartSvg chart={subgroupChart.xbar} title={`${active} · subgroup means`} />}
            {subgroupChart && <RuleLine chart={subgroupChart.range} label="Range signals" enabled={enabledRules} />}
            {subgroupChart && <ControlChartSvg chart={subgroupChart.range} title={`${active} · subgroup ranges`} />}
            {attribute && (
              <ControlChartSvg
                chart={attribute.chart}
                title={`${defectCol} = ${activeDefect} · ${mode === 'p' ? 'defect rate' : mode === 'u' ? 'defects per unit' : 'defect counts'}`}
                percent={mode === 'p'}
                precision={mode === 'u' ? 4 : 2}
              />
            )}

            {isAttribute && attribute ? (
              <div className="spc-grid">
                <div><span>{mode === 'p' ? 'Centre p̄' : mode === 'u' ? 'Centre ū' : 'Centre c̄'}</span><strong>{mode === 'p' ? `${(Number.isFinite(attribute.rate) ? attribute.rate * 100 : 0).toFixed(2)}%` : fmt(attribute.rate, 4)}</strong></div>
                <div><span>UCL</span><strong>{mode === 'p' ? `${(attribute.chart.ucl * 100).toFixed(2)}%` : fmt(attribute.chart.ucl, 4)}</strong></div>
                <div><span>LCL</span><strong>{mode === 'p' ? `${(attribute.chart.lcl * 100).toFixed(2)}%` : fmt(attribute.chart.lcl, 4)}</strong></div>
                <div><span>{mode === 'p' ? 'σ p' : mode === 'u' ? 'σ u' : 'σ c'}</span><strong>{fmt(attribute.chart.sigma, 4)}</strong></div>
                <div><span>Defectives</span><strong>{attribute.defective.toLocaleString()}</strong></div>
                <div><span>{mode === 'u' ? 'Units' : 'Inspected'}</span><strong>{attribute.inspected.toLocaleString()}</strong></div>
                <div><span>Subgroups</span><strong>{attribute.groups.toLocaleString()}</strong></div>
                <div><span>Group size</span><strong>{attribute.size}</strong></div>
              </div>
            ) : (
            <div className="spc-grid">
              <div><span>Centre</span><strong>{fmt(main?.center)}</strong></div>
              <div><span>UCL</span><strong>{fmt(main?.ucl)}</strong></div>
              <div><span>LCL</span><strong>{fmt(main?.lcl)}</strong></div>
              <div><span>σ within</span><strong>{fmt(main?.sigma, 3)}</strong></div>
              <div><span>Cp</span><strong>{fmt(cap.cp)}</strong></div>
              <div><span>Cpk</span><strong>{fmt(cap.cpk)}</strong></div>
              <div><span>Pp</span><strong>{fmt(cap.pp)}</strong></div>
              <div><span>Ppk</span><strong>{fmt(cap.ppk)}</strong></div>
              <div><span>In spec</span><strong>{cap.inSpec === null ? '—' : `${((cap.inSpec / Math.max(1, cap.total)) * 100).toFixed(1)}%`}</strong></div>
              <div><span>Defects</span><strong>{cap.inSpec === null ? '—' : `${cap.below + cap.above}`}</strong></div>
            </div>
            )}

            {!isAttribute && cap.below + cap.above > 0 && (
              <div className="spc-note">
                {cap.below} below LSL · {cap.above} above USL
                {defectRate !== null ? ` · ${(defectRate * 100).toFixed(2)}% outside specification` : ''}
              </div>
            )}

            {!isAttribute && ((shape.skewness !== null && Math.abs(shape.skewness) > 1) || (shape.autocorrelation !== null && Math.abs(shape.autocorrelation) > 0.3)) ? (
              <div className="spc-note">
                {shape.skewness !== null && Math.abs(shape.skewness) > 1
                  ? `Distribution skew ${shape.skewness.toFixed(2)}. `
                  : ''}
                {shape.autocorrelation !== null && Math.abs(shape.autocorrelation) > 0.3
                  ? `Adjacent values correlate at ${shape.autocorrelation.toFixed(2)}. `
                  : ''}
                Shewhart limits assume independent, roughly normal measurements; read signals in that light.
              </div>
            ) : null}

            <details className="spc-rule-config">
              <summary>Rules {enabledRules.length}/8</summary>
              <div className="spc-rule-grid">
                {RULE_NAMES.map((name, index) => {
                  const rule = index + 1;
                  const on = enabledRules.includes(rule);
                  return (
                    <label key={rule}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => setEnabledRules((previous) => (on ? previous.filter((entry) => entry !== rule) : [...previous, rule].sort((a, b) => a - b)))}
                      />
                      <span>Rule {rule} · {name}</span>
                    </label>
                  );
                })}
              </div>
            </details>

            <div className="spc-rules">
              <div className="stat-heading">Rule signals</div>
              {rules.length ? (
                <ul>
                  {rules.map((rule) => (
                    <li key={rule.rule}>
                      <span>Rule {rule.rule}</span>
                      <span>{rule.label}</span>
                      <span>{rule.count}× · first at point {rule.first + 1}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="stat-empty-note">No enabled Nelson rule signals in this scope.</div>
              )}
            </div>

            <div className="fp-note">
              Individuals use MR-bar / 1.128; X-bar/R use the standard A2, D3 and D4 constants for n = 2–10.
              Cp/Cpk use the within-subgroup sigma, Pp/Ppk the overall sample deviation. Nelson rules 1–8 are
              checked against the chart centre and sigma. Control limits and capability follow the active filters.
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

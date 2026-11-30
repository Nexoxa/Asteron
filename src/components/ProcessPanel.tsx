import { useMemo, useState } from 'react';
import { capability, individualsChart, ruleSummary, SUBGROUP_SIZES, xbarRChart, type ControlChart } from '../lib/spc';
import { numericColumns, numericValues } from '../lib/stats';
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

function ControlChartSvg({ chart, title }: { chart: ControlChart; title: string }) {
  const width = 320;
  const height = 132;
  const pad = { l: 44, r: 10, t: 10, b: 16 };
  const pw = width - pad.l - pad.r;
  const ph = height - pad.t - pad.b;
  const [lo, hi] = chartDomain(chart);
  const x = (index: number) => pad.l + (chart.points.length <= 1 ? pw / 2 : (index / (chart.points.length - 1)) * pw);
  const y = (value: number) => pad.t + ph - ((value - lo) / (hi - lo)) * ph;
  const line = chart.points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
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
        <text x={pad.l - 4} y={y(chart.ucl) + 3} textAnchor="end" fontSize={8} fill="#a4553f">UCL {fmt(chart.ucl)}</text>
        <text x={pad.l - 4} y={y(chart.center) + 3} textAnchor="end" fontSize={8} fill="#2b7f87">{fmt(chart.center)}</text>
        <text x={pad.l - 4} y={y(chart.lcl) + 3} textAnchor="end" fontSize={8} fill="#a4553f">LCL {fmt(chart.lcl)}</text>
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
            <title>{`Point ${point.index + 1}: ${fmt(point.value, 4)}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

export default function ProcessPanel({ rows, columns, onTab, onClose }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const [column, setColumn] = useState(() => numeric[0] ?? '');
  const [mode, setMode] = useState<'individuals' | 'subgroups'>('individuals');
  const [size, setSize] = useState(5);
  const [lslText, setLslText] = useState('');
  const [uslText, setUslText] = useState('');
  const active = numeric.includes(column) ? column : numeric[0] ?? '';
  const values = useMemo(() => (active ? numericValues(rows, active) : []), [rows, active]);

  const individual = useMemo(() => (mode === 'individuals' ? individualsChart(values) : null), [mode, values]);
  const subgroupChart = useMemo(() => (mode === 'subgroups' ? xbarRChart(values, size) : null), [mode, values, size]);
  const main = individual?.individuals ?? subgroupChart?.xbar ?? null;
  const rules = main ? ruleSummary(main) : [];
  const outCount = main ? main.points.filter((point) => point.out).length : 0;

  const lsl = lslText.trim() === '' || !Number.isFinite(Number(lslText)) ? null : Number(lslText);
  const usl = uslText.trim() === '' || !Number.isFinite(Number(uslText)) ? null : Number(uslText);
  const cap = useMemo(() => capability(values, lsl, usl, main?.sigma ?? null), [values, lsl, usl, main]);

  const verdict = !values.length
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
        {!numeric.length ? (
          <div className="data-empty">This dataset has no numeric columns to monitor.</div>
        ) : (
          <>
            <label className="spc-field">
              <span>Variable</span>
              <select value={active} onChange={(event) => setColumn(event.target.value)} aria-label="Process column">
                {numeric.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>

            <div className="spc-row">
              <label className="spc-field">
                <span>Chart</span>
                <select value={mode} onChange={(event) => setMode(event.target.value as 'individuals' | 'subgroups')} aria-label="Control chart type">
                  <option value="individuals">Individuals (I-MR)</option>
                  <option value="subgroups">X-bar &amp; R</option>
                </select>
              </label>
              {mode === 'subgroups' && (
                <label className="spc-field spc-narrow">
                  <span>Subgroup</span>
                  <select value={size} onChange={(event) => setSize(Number(event.target.value))} aria-label="Subgroup size">
                    {SUBGROUP_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
            </div>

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

            <div className={`spc-status ${verdict === 'In control' ? 'ok' : verdict === 'Out of control' ? 'bad' : ''}`}>
              <strong>{verdict}</strong>
              <span>{values.length.toLocaleString()} values · {outCount} beyond limits · {rules.length} rule signal{rules.length === 1 ? '' : 's'}</span>
            </div>

            {subgroupChart && (
              <div className="spc-note">
                {subgroupChart.groups} subgroups of {subgroupChart.size}
                {subgroupChart.skipped ? ` · ${subgroupChart.skipped} trailing row${subgroupChart.skipped === 1 ? '' : 's'} unused` : ''}
              </div>
            )}

            {individual && <ControlChartSvg chart={individual.individuals} title={`${active} · individuals`} />}
            {individual && <ControlChartSvg chart={individual.movingRange} title={`${active} · moving range`} />}
            {subgroupChart && <ControlChartSvg chart={subgroupChart.xbar} title={`${active} · subgroup means`} />}
            {subgroupChart && <ControlChartSvg chart={subgroupChart.range} title={`${active} · subgroup ranges`} />}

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

            {cap.below + cap.above > 0 && (
              <div className="spc-note">
                {cap.below} below LSL · {cap.above} above USL
                {defectRate !== null ? ` · ${(defectRate * 100).toFixed(2)}% outside specification` : ''}
              </div>
            )}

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
                <div className="stat-empty-note">No Nelson rule signals in this scope.</div>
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

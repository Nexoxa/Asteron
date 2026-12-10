import { useId, useMemo, useState } from 'react';
import { rowsInScope, type SelectionScope } from '../lib/selection';
import type { Column, Row, SideTab } from '../lib/types';
import type { MapLayer } from '../lib/geo';
import {
  correlationMatrix,
  cumulativeFrequency,
  dependencyStrength,
  describe,
  frequency,
  missingCount,
  numericColumns,
  numericValues,
  strongestPairs,
} from '../lib/stats';
import {
  binomialCdf,
  binomialPmf,
  exponentialCdf,
  exponentialPdf,
  fitNormal,
  kernelDensity,
  ksComparison,
  normalCdf,
  normalPdf,
  normalQq,
  poissonCdf,
  poissonPmf,
  weibullCdf,
  weibullPdf,
} from '../lib/distribution';
import SideTabs from './SideTabs';
import HypothesisTests from './HypothesisTests';
import SamplingAnalysis from './SamplingAnalysis';
import ExternalAnalysis from './ExternalAnalysis';
import ModelDevelopment from './ModelDevelopment';
import ModelRegistry from './ModelRegistry';
import PredictiveModelling from './PredictiveModelling';
import RegressionAnalysis from './RegressionAnalysis';
import SupervisedAnalysis from './SupervisedAnalysis';
import TimeSeriesAnalysis from './TimeSeriesAnalysis';
import UnsupervisedAnalysis from './UnsupervisedAnalysis';
import SpatialAnalysis from './SpatialAnalysis';
import MaintenanceAnalysis from './MaintenanceAnalysis';
import ReliabilityAnalysis from './ReliabilityAnalysis';
import ProcessEngineering from './ProcessEngineering';
import EnergyAnalysis from './EnergyAnalysis';
import WellPathSeparation from './WellPathSeparation';

type Props = {
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
  mapLayers?: MapLayer[];
  onMark?: (ids: number[], additive: boolean) => void;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

const MAX_MATRIX_COLUMNS = 8;

function num(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 1e-4)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function correlationTone(value: number): string {
  const alpha = Math.min(0.85, Math.abs(value) * 0.85);
  return value >= 0 ? `rgba(24, 127, 138, ${alpha})` : `rgba(160, 42, 34, ${alpha})`;
}

const SCOPES: { id: SelectionScope; label: string }[] = [
  { id: 'all', label: 'All rows' },
  { id: 'marked', label: 'Marked' },
  { id: 'unmarked', label: 'Unmarked' },
];

export default function StatisticsPanel({ rows, columns, marked, mapLayers, onMark, onTab, onClose }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const [selected, setSelected] = useState(() => numeric[0] ?? '');
  const [scope, setScope] = useState<SelectionScope>('all');
  const activeScope: SelectionScope = scope !== 'all' && marked.size === 0 ? 'all' : scope;
  const scopedRows = useMemo(() => rowsInScope(rows, marked, activeScope), [rows, marked, activeScope]);
  const active = numeric.includes(selected) ? selected : numeric[0] ?? '';

  const values = useMemo(() => (active ? numericValues(scopedRows, active) : []), [scopedRows, active]);
  const summary = useMemo(
    () => describe(values, active ? missingCount(scopedRows, active) : 0),
    [values, scopedRows, active]
  );
  const bins = useMemo(() => cumulativeFrequency(frequency(values, 8)), [values]);
  const matrixColumns = numeric.slice(0, MAX_MATRIX_COLUMNS);
  const matrix = useMemo(
    () =>
      correlationMatrix(
        matrixColumns.map((name) => ({
          name,
          values: scopedRows.map((row) => {
            const value = Number(row[name]);
            return Number.isFinite(value) ? value : null;
          }),
        }))
      ),
    [scopedRows, matrixColumns]
  );
  const pairs = useMemo(() => strongestPairs(matrix, 4), [matrix]);
  const maxBin = Math.max(1, ...bins.map((bin) => bin.count));

  const qqClipId = `qq-clip-${useId().replace(/:/g, '')}`;
  const [distribution, setDistribution] = useState<'normal' | 'binomial' | 'poisson' | 'exponential' | 'weibull'>('normal');
  const [atInput, setAtInput] = useState('');
  const [params, setParams] = useState({ n: '10', p: '0.5', lambda: '2', rate: '1', shape: '2', scale: '1' });
  const setParam = (key: keyof typeof params, value: string) => setParams((prev) => ({ ...prev, [key]: value }));
  const fit = useMemo(() => fitNormal(values), [values]);
  const density = useMemo(() => kernelDensity(values), [values]);
  const qq = useMemo(() => {
    const all = normalQq(values);
    const step = Math.max(1, Math.ceil(all.length / 160));
    return all.filter((_, index) => index % step === 0 || index === all.length - 1);
  }, [values]);

  const probability = useMemo(() => {
    const typed = Number(atInput);
    const explicit = atInput.trim() !== '' && Number.isFinite(typed);
    switch (distribution) {
      case 'binomial': {
        const n = Math.max(0, Math.round(Number(params.n) || 0));
        const p = Math.min(1, Math.max(0, Number(params.p) || 0));
        const k = Math.max(0, Math.min(n, Math.round(explicit ? typed : n * p)));
        return { at: k, lower: binomialCdf(k, n, p), upper: 1 - binomialCdf(k - 1, n, p), density: binomialPmf(k, n, p), label: `P(X = ${k})` };
      }
      case 'poisson': {
        const lambda = Math.max(0, Number(params.lambda) || 0);
        const k = Math.max(0, Math.round(explicit ? typed : lambda));
        return { at: k, lower: poissonCdf(k, lambda), upper: 1 - poissonCdf(k - 1, lambda), density: poissonPmf(k, lambda), label: `P(X = ${k})` };
      }
      case 'exponential': {
        const rate = Number(params.rate) || 1;
        const x = explicit ? typed : 1 / Math.max(1e-9, rate);
        return { at: x, lower: exponentialCdf(x, rate), upper: 1 - exponentialCdf(x, rate), density: exponentialPdf(x, rate), label: 'Density at x' };
      }
      case 'weibull': {
        const shape = Math.max(1e-6, Number(params.shape) || 1);
        const scale = Math.max(1e-6, Number(params.scale) || 1);
        const x = explicit ? typed : scale;
        return { at: x, lower: weibullCdf(x, shape, scale), upper: 1 - weibullCdf(x, shape, scale), density: weibullPdf(x, shape, scale), label: 'Density at x' };
      }
      default: {
        const sd = fit.sd > 0 ? fit.sd : 1;
        const x = explicit ? typed : fit.mean;
        return { at: x, lower: normalCdf(x, fit.mean, sd), upper: 1 - normalCdf(x, fit.mean, sd), density: normalPdf(x, fit.mean, sd), label: 'Density at x' };
      }
    }
  }, [distribution, atInput, params, fit]);

  const markedRows = useMemo(() => rows.filter((row) => marked.has(Number(row.__id))), [rows, marked]);
  const unmarkedRows = useMemo(() => rows.filter((row) => !marked.has(Number(row.__id))), [rows, marked]);
  const comparison = useMemo(
    () => ksComparison(numericValues(markedRows, active), numericValues(unmarkedRows, active)),
    [markedRows, unmarkedRows, active]
  );

  const plot = useMemo(() => {
    if (bins.length < 1 || values.length < 2) return null;
    const width = 300;
    const height = 132;
    const pad = 16;
    const lo = bins[0].lo;
    const hi = bins[bins.length - 1].hi;
    const binWidth = (hi - lo) / bins.length;
    const top = Math.max(1, ...bins.map((bin) => bin.count), ...density.map((point) => point.y * values.length * binWidth));
    const px = (x: number) => pad + ((x - lo) / (hi - lo || 1)) * (width - pad * 2);
    const py = (count: number) => height - 22 - (count / top) * (height - 38);
    const curve = (points: { x: number; y: number }[]) =>
      points.map((point, index) => `${index ? 'L' : 'M'}${px(point.x).toFixed(1)},${py(point.y).toFixed(1)}`).join(' ');
    const normalPoints = Array.from({ length: 60 }, (_, index) => {
      const x = lo + ((hi - lo) * index) / 59;
      return { x, y: fit.sd > 0 ? normalPdf(x, fit.mean, fit.sd) * values.length * binWidth : 0 };
    });
    const kdePoints = density.map((point) => ({ x: point.x, y: point.y * values.length * binWidth }));
    return { width, height, pad, lo, hi, px, py, curve, normalPoints, kdePoints };
  }, [bins, values, fit, density]);

  const qqPlot = useMemo(() => {
    if (qq.length < 3) return null;
    const size = 132;
    const pad = 16;
    const theoretical = qq.map((point) => point.theoretical);
    const samples = qq.map((point) => point.sample);
    const t0 = Math.min(...theoretical);
    const t1 = Math.max(...theoretical);
    const s0 = Math.min(...samples);
    const s1 = Math.max(...samples);
    const px = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (size - pad * 2);
    const py = (s: number) => size - pad - ((s - s0) / (s1 - s0 || 1)) * (size - pad * 2);
    const line = fit.sd > 0
      ? `M${px(t0)},${py(fit.mean + fit.sd * t0)} L${px(t1)},${py(fit.mean + fit.sd * t1)}`
      : '';
    return { size, pad, px, py, line };
  }, [qq, fit]);

  const measures: { label: string; value: string }[] = [
    { label: 'Rows', value: num(summary.count, 0) },
    { label: 'Missing', value: num(summary.missing, 0) },
    { label: 'Sum', value: num(summary.sum) },
    { label: 'Mean', value: num(summary.mean) },
    { label: 'Median', value: num(summary.median) },
    { label: 'Mode', value: summary.modes.length ? summary.modes.map((mode) => num(mode)).join(', ') : '—' },
    { label: 'Minimum', value: num(summary.min) },
    { label: 'Maximum', value: num(summary.max) },
    { label: 'Range', value: num(summary.range) },
    { label: 'Variance', value: num(summary.variance) },
    { label: 'Std deviation', value: num(summary.stdDev) },
    { label: 'Std error', value: num(summary.stdError) },
    { label: 'Q1', value: num(summary.q1) },
    { label: 'Q3', value: num(summary.q3) },
    { label: 'IQR', value: num(summary.iqr) },
    { label: 'Skewness', value: num(summary.skewness) },
    { label: 'Kurtosis', value: num(summary.kurtosis) },
  ];

  return (
    <aside className="filter-panel data-panel">
      <SideTabs active="stats" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Statistics</span>
        <span className="fp-count">
          {activeScope === 'all'
            ? `${rows.length.toLocaleString()} filtered rows`
            : `${scopedRows.length.toLocaleString()} ${activeScope} rows`}
        </span>
      </div>
      <div className="fp-body">
        {rows.length > 0 && (
          <div className="stat-scope" role="group" aria-label="Statistics scope">
            {SCOPES.map((entry) => (
              <button
                key={entry.id}
                className={`scope-btn ${activeScope === entry.id ? 'active' : ''}`}
                aria-pressed={activeScope === entry.id}
                disabled={entry.id !== 'all' && !marked.size}
                title={entry.id === 'all' ? 'All rows in the filtered scope' : 'Use the marked rows as the calculation input'}
                onClick={() => setScope(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
        {!numeric.length ? (
          <div className="data-empty">This dataset has no numeric columns to summarize.</div>
        ) : (
          <>
            <select
              className="fp-search stat-select"
              value={active}
              onChange={(event) => setSelected(event.target.value)}
              aria-label="Column to summarize"
            >
              {numeric.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>

            <div className="stat-grid">
              {measures.map((measure) => (
                <div className="stat-cell" key={measure.label}>
                  <span className="stat-label">{measure.label}</span>
                  <span className="stat-value">{measure.value}</span>
                </div>
              ))}
            </div>

            <div className="stat-heading">Distribution</div>
            <div className="stat-bars">
              {bins.map((bin) => (
                <div className="stat-bar-row" key={bin.label} title={`${bin.count} values · ${bin.cumulativePct.toFixed(1)}% at or below`}>
                  <span className="stat-bar-label">{bin.label}</span>
                  <span className="stat-bar-track">
                    <span className="stat-bar-fill" style={{ width: `${(bin.count / maxBin) * 100}%` }} />
                  </span>
                  <span className="stat-bar-count">{bin.count.toLocaleString()}</span>
                </div>
              ))}
              {!bins.length && <div className="data-empty">No numeric values in the current selection.</div>}
            </div>

            <div className="stat-heading">Probability &amp; fit</div>
            <div className="stat-prob-grid">
              <label className="stat-prob-field">
                <span>Distribution</span>
                <select
                  value={distribution}
                  onChange={(event) => setDistribution(event.target.value as typeof distribution)}
                  aria-label="Probability distribution"
                >
                  <option value="normal">Normal (fitted)</option>
                  <option value="binomial">Binomial</option>
                  <option value="poisson">Poisson</option>
                  <option value="exponential">Exponential</option>
                  <option value="weibull">Weibull</option>
                </select>
              </label>
              {distribution === 'binomial' && (
                <>
                  <label className="stat-prob-field"><span>Trials (n)</span><input type="number" min={0} max={10000} step={1} value={params.n} onChange={(event) => setParam('n', event.target.value)} aria-label="Binomial trials" /></label>
                  <label className="stat-prob-field"><span>Success p</span><input type="number" min={0} max={1} step={0.05} value={params.p} onChange={(event) => setParam('p', event.target.value)} aria-label="Binomial success probability" /></label>
                </>
              )}
              {distribution === 'poisson' && (
                <label className="stat-prob-field"><span>Rate (λ)</span><input type="number" min={0} step={0.5} value={params.lambda} onChange={(event) => setParam('lambda', event.target.value)} aria-label="Poisson rate" /></label>
              )}
              {distribution === 'exponential' && (
                <label className="stat-prob-field"><span>Rate (λ)</span><input type="number" min={0} step={0.5} value={params.rate} onChange={(event) => setParam('rate', event.target.value)} aria-label="Exponential rate" /></label>
              )}
              {distribution === 'weibull' && (
                <>
                  <label className="stat-prob-field"><span>Shape (k)</span><input type="number" min={0} step={0.5} value={params.shape} onChange={(event) => setParam('shape', event.target.value)} aria-label="Weibull shape" /></label>
                  <label className="stat-prob-field"><span>Scale (λ)</span><input type="number" min={0} step={0.5} value={params.scale} onChange={(event) => setParam('scale', event.target.value)} aria-label="Weibull scale" /></label>
                </>
              )}
              <label className="stat-prob-field">
                <span>{distribution === 'binomial' || distribution === 'poisson' ? 'k' : 'x'}</span>
                <input type="number" step="any" value={atInput} placeholder={distribution === 'normal' ? num(fit.mean) : 'centre'} onChange={(event) => setAtInput(event.target.value)} aria-label="Probability point" />
              </label>
            </div>
            <div className="stat-grid stat-prob-values">
              <div className="stat-cell"><span className="stat-label">P(X ≤ {num(probability.at, 2)})</span><span className="stat-value">{probability.lower.toFixed(4)}</span></div>
              <div className="stat-cell"><span className="stat-label">P(X ≥ {num(probability.at, 2)})</span><span className="stat-value">{probability.upper.toFixed(4)}</span></div>
              <div className="stat-cell"><span className="stat-label">{probability.label}</span><span className="stat-value">{probability.density.toFixed(4)}</span></div>
            </div>
            {distribution === 'normal' && (
              <div className="stat-fit-note">
                Fitted normal: mean {num(fit.mean)} · sd {num(fit.sd)} · {fit.count.toLocaleString()} values
                {fit.sd === 0 && ' · no spread to fit'}
              </div>
            )}

            {plot ? (
              <div className="stat-charts">
                <figure className="stat-chart">
                  <figcaption>Histogram · kernel density{distribution === 'normal' ? ' · fitted normal' : ''}</figcaption>
                  <svg viewBox={`0 0 ${plot.width} ${plot.height}`} role="img" aria-label="Histogram with density and fitted normal curve">
                    {bins.map((bin) => (
                      <rect
                        key={bin.label}
                        x={plot.px(bin.lo) + 0.5}
                        y={plot.py(bin.count)}
                        width={Math.max(0.5, plot.px(bin.hi) - plot.px(bin.lo) - 1)}
                        height={Math.max(1, plot.py(0) - plot.py(bin.count))}
                        fill="#c9d8dd"
                      />
                    ))}
                    <path d={plot.curve(plot.kdePoints)} fill="none" stroke="#2ba3ae" strokeWidth={1.4} />
                    {distribution === 'normal' && plot.normalPoints.some((point) => point.y > 0) && (
                      <path d={plot.curve(plot.normalPoints)} fill="none" stroke="#b03a2e" strokeWidth={1.2} strokeDasharray="4 3" />
                    )}
                    <line x1={plot.pad} x2={plot.width - plot.pad} y1={plot.height - 22} y2={plot.height - 22} stroke="#d5dbe1" />
                    <text x={plot.pad} y={plot.height - 7} fontSize={8.5} fill="#7a838f">{num(plot.lo)}</text>
                    <text x={plot.width - plot.pad} y={plot.height - 7} fontSize={8.5} fill="#7a838f" textAnchor="end">{num(plot.hi)}</text>
                  </svg>
                </figure>
                {qqPlot && (
                  <figure className="stat-chart">
                    <figcaption>Normal Q-Q</figcaption>
                    <svg viewBox={`0 0 ${qqPlot.size} ${qqPlot.size}`} role="img" aria-label="Normal quantile-quantile plot">
                      <defs>
                        <clipPath id={qqClipId}>
                          <rect x={qqPlot.pad} y={qqPlot.pad} width={qqPlot.size - qqPlot.pad * 2} height={qqPlot.size - qqPlot.pad * 2} />
                        </clipPath>
                      </defs>
                      <rect x={qqPlot.pad} y={qqPlot.pad} width={qqPlot.size - qqPlot.pad * 2} height={qqPlot.size - qqPlot.pad * 2} fill="#fbfcfd" stroke="#e1e4e9" />
                      {qqPlot.line && <path d={qqPlot.line} fill="none" stroke="#b03a2e" strokeWidth={1} strokeDasharray="4 3" clipPath={`url(#${qqClipId})`} />}
                      {qq.map((point, index) => (
                        <circle key={index} cx={qqPlot.px(point.theoretical)} cy={qqPlot.py(point.sample)} r={1.8} fill="#2ba3ae" fillOpacity={0.7} />
                      ))}
                    </svg>
                  </figure>
                )}
              </div>
            ) : (
              <div className="stat-empty-note">Add at least two numeric values to fit a distribution.</div>
            )}

            <div className="stat-heading">Distribution comparison</div>
            {comparison.n1 && comparison.n2 ? (
              <div className="stat-compare">
                <span>Marked vs unmarked · KS D {comparison.d.toFixed(3)} · 5% critical {comparison.critical.toFixed(3)}</span>
                <span className={comparison.significant ? 'stat-compare-diff' : 'stat-compare-same'}>
                  {comparison.significant ? 'distributions differ' : 'no significant difference'}
                </span>
                <span className="muted">{comparison.n1.toLocaleString()} vs {comparison.n2.toLocaleString()} values</span>
              </div>
            ) : (
              <div className="stat-empty-note">Mark rows to compare their {active || 'numeric'} distribution with the unmarked remainder.</div>
            )}

            <SamplingAnalysis values={values} column={active} />

            <TimeSeriesAnalysis rows={scopedRows} columns={columns} />

            <RegressionAnalysis rows={scopedRows} columns={columns} />

            <SupervisedAnalysis rows={scopedRows} columns={columns} />

            <PredictiveModelling rows={scopedRows} columns={columns} />

            <ModelDevelopment rows={scopedRows} columns={columns} />

            <ExternalAnalysis rows={scopedRows} columns={columns} />

            <ModelRegistry />

            <UnsupervisedAnalysis rows={scopedRows} columns={columns} />

                        <MaintenanceAnalysis rows={scopedRows} columns={columns} />

            <ReliabilityAnalysis rows={scopedRows} columns={columns} />

            <ProcessEngineering rows={scopedRows} columns={columns} />

            <EnergyAnalysis rows={scopedRows} columns={columns} />

            <WellPathSeparation rows={scopedRows} columns={columns} />

            <SpatialAnalysis rows={scopedRows} columns={columns} mapLayers={mapLayers} onMark={onMark} />

            <div className="stat-heading">Correlation{matrixColumns.length > 1 ? ` · ${matrixColumns.length} numeric columns` : ''}
            </div>
            {matrixColumns.length > 1 ? (
              <>
                <div className="stat-matrix-wrap">
                  <table className="stat-matrix">
                    <thead>
                      <tr>
                        <th />
                        {matrixColumns.map((name) => (
                          <th key={name} title={name}>{name.slice(0, 3)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixColumns.map((name, rowIndex) => (
                        <tr key={name}>
                          <th title={name}>{name.length > 14 ? `${name.slice(0, 13)}…` : name}</th>
                          {matrixColumns.map((other, colIndex) => {
                            const value = matrix.matrix[rowIndex][colIndex];
                            return (
                              <td
                                key={other}
                                style={value === null ? undefined : { background: correlationTone(value) }}
                                title={value === null ? `${name} vs ${other}: no comparable spread` : `${name} vs ${other}: ${value.toFixed(3)}`}
                              >
                                {value === null ? '—' : value.toFixed(2)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="stat-heading">Strongest relationships</div>
                {pairs.length ? (
                  <ul className="stat-pairs">
                    {pairs.map((pair) => (
                      <li key={`${pair.a}|${pair.b}`}>
                        <span className="stat-pair-names">{pair.a} · {pair.b}</span>
                        <span className="stat-pair-strength">{dependencyStrength(pair.value)}</span>
                        <span className={`stat-pair-value ${pair.value >= 0 ? 'positive' : 'negative'}`}>
                          {pair.value.toFixed(3)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="stat-empty-note">Not enough variation to correlate these columns.</div>
                )}
              </>
            ) : (
              <div className="stat-empty-note">Add a second numeric column to compare relationships.</div>
            )}
            <div className="fp-note">
              Pearson correlation, computed per column pair on rows where both values are present. Variance and standard
              deviation use the sample denominator (n − 1); skewness and kurtosis are population moments. Statistics follow the
              active filters; the scope switches the whole panel between all rows, the marked selection or the unmarked remainder.
              The normal curve uses the method-of-moments fit and the density uses Silverman's rule of thumb; the Q-Q plot uses
              standard-normal quantiles. Distribution comparison is a two-sample Kolmogorov–Smirnov test at the 5% asymptotic
              critical value.
            </div>
          </>
        )}
        {!numeric.length && <MaintenanceAnalysis rows={scopedRows} columns={columns} />}
        {!numeric.length && <ReliabilityAnalysis rows={scopedRows} columns={columns} />}
        {!numeric.length && <ProcessEngineering rows={scopedRows} columns={columns} />}
        {!numeric.length && <EnergyAnalysis rows={scopedRows} columns={columns} />}
        {!numeric.length && <WellPathSeparation rows={scopedRows} columns={columns} />}
        {!numeric.length && <SpatialAnalysis rows={scopedRows} columns={columns} mapLayers={mapLayers} onMark={onMark} />}
        <HypothesisTests rows={scopedRows} columns={columns} activeColumn={active} />
      </div>
    </aside>
  );
}

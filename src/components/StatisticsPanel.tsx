import { useMemo, useState } from 'react';
import { rowsInScope, type SelectionScope } from '../lib/selection';
import type { Column, Row, SideTab } from '../lib/types';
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
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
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

export default function StatisticsPanel({ rows, columns, marked, onTab, onClose }: Props) {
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
        {!numeric.length ? (
          <div className="data-empty">This dataset has no numeric columns to summarize.</div>
        ) : (
          <>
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

            <div className="stat-heading">
              Correlation{matrixColumns.length > 1 ? ` · ${matrixColumns.length} numeric columns` : ''}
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
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

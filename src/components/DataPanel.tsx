import { useMemo, useState } from 'react';
import type { Dataset, SideTab } from '../lib/types';
import { datasetQuality, dateCadence, missingOverview, profileColumn } from '../lib/profile';
import { frequency, numericValues } from '../lib/stats';
import { buildLineage } from '../lib/lineage';
import SideTabs from './SideTabs';

type Props = {
  dataset: Dataset;
  editing: boolean;
  filterCount?: number;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
  onAddColumn: () => void;
  onRemoveColumn: (name: string) => void;
  tables: Dataset[];
  onAddReference: () => void;
  onMarkRows?: (ids: number[]) => void;
};

function blank(value: unknown): boolean {
  return value === null || value === undefined || value === '' || (typeof value === 'number' && !Number.isFinite(value));
}

/** Equal-width bins scaled to the tallest bin, for the column detail view. */
function numericDistribution(rows: Dataset['rows'], name: string) {
  const bins = frequency(numericValues(rows, name), 6);
  const max = Math.max(1, ...bins.map((bin) => bin.count));
  return bins.map((bin) => ({ label: bin.label, count: bin.count, width: (bin.count / max) * 100 }));
}

function numberText(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return String(Math.round(value * 100) / 100);
}

export default function DataPanel({ dataset, editing, filterCount = 0, onTab, onClose, onAddColumn, onRemoveColumn, onMarkRows, tables, onAddReference }: Props) {
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showLineage, setShowLineage] = useState(true);

  const numeric = useMemo(() => dataset.columns.filter((column) => column.type === 'number'), [dataset.columns]);
  const profiles = useMemo(() => {
    const map = new Map<string, ReturnType<typeof profileColumn>>();
    for (const column of dataset.columns) map.set(column.name, profileColumn(dataset.rows, column, numeric));
    return map;
  }, [dataset, numeric]);
  const quality = useMemo(() => datasetQuality(dataset.rows, dataset.columns), [dataset]);
  const missing = useMemo(() => missingOverview(dataset.rows, dataset.columns), [dataset]);
  const incompleteIds = useMemo(
    () => dataset.rows
      .filter((row) => dataset.columns.some((column) => blank(row[column.name])))
      .map((row) => Number(row.__id))
      .filter((id) => Number.isFinite(id)),
    [dataset]
  );
  const lineage = useMemo(() => buildLineage(dataset, filterCount), [dataset, filterCount]);

  const columns = dataset.columns.filter((column) => column.name.toLowerCase().includes(query.toLowerCase()));
  const calculated = dataset.columns.filter((column) => column.calculated).length;

  return (
    <aside className="filter-panel data-panel">
      <SideTabs active="data" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Data in analysis</span>
        <span className="fp-count">{dataset.rows.length.toLocaleString()} rows · {dataset.columns.length} columns</span>
      </div>
      <div className="fp-body">
        <div className="data-quality" title={quality.issues.length ? quality.issues.join('\n') : 'No completeness or duplication issues detected'}>
          <span className="dq-score">Quality {quality.score}</span>
          <span className="dq-meta">
            {(100 - quality.completeness).toFixed(1)}% empty · {quality.duplicates.toLocaleString()} dup
          </span>
        </div>
        <details className="data-missing">
          <summary>Missing data <span>{missing.incompleteRows.toLocaleString()} incomplete row{missing.incompleteRows === 1 ? '' : 's'}</span></summary>
          <div className="data-missing-grid">
            <span>Complete rows</span><b>{missing.completeRows.toLocaleString()}</b>
            <span>Incomplete rows</span><b>{missing.incompleteRows.toLocaleString()}</b>
          </div>
          {missing.columns.length ? (
            <ul className="data-missing-cols">
              {missing.columns.slice(0, 8).map((entry) => (
                <li key={entry.name}>
                  <span>{entry.name}</span>
                  <span>{entry.missing.toLocaleString()} · {entry.pct.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="stat-empty-note">Every cell is present.</div>
          )}
          {incompleteIds.length > 0 && onMarkRows ? (
            <button className="tbtn data-mark-missing" onClick={() => onMarkRows(incompleteIds)}>
              Mark incomplete rows
            </button>
          ) : null}
          <div className="fp-note">
            Marking puts incomplete rows in details and every visual. Filters keep blanks until narrowed, and a calculated
            <code> COALESCE </code> column is the non-destructive way to substitute a value.
          </div>
        </details>
        <div className="data-actions">
          <input className="fp-search" placeholder="Search columns" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button
            className="tbtn primary data-add"
            onClick={onAddColumn}
            disabled={!editing}
            title={editing ? 'Create a formula-backed column' : 'Switch to Editing mode to add columns'}
          >＋ Calculated column</button>
        </div>
        <div className="data-meta">
          <span>{dataset.name}</span>
          <span>{calculated ? `${calculated} calculated` : 'source columns only'}</span>
        </div>
        {columns.map((column) => {
          const profile = profiles.get(column.name)!;
          const open = expanded === column.name;
          return (
            <div className={`data-col ${open ? 'open' : ''}`} key={column.name}>
              <div className="data-col-top">
                <button
                  className="data-expand"
                  onClick={() => setExpanded(open ? null : column.name)}
                  title={open ? 'Hide profile' : 'Show value distribution, outliers and relationships'}
                  aria-expanded={open}
                >
                  {open ? '▾' : '▸'}
                </button>
                <span className="data-col-name" title={column.name}>{column.name}</span>
                {column.calculated && <span className="data-calc" title="Calculated column">ƒ</span>}
                <span className={`data-type ${column.type}`}>{column.type}</span>
              </div>
              {column.calculated && column.formula && <div className="data-formula">{column.formula}</div>}
              <div className="data-profile">
                {profile.rangeLabel}
                {profile.missing > 0 ? ` · ${profile.missing.toLocaleString()} empty` : ' · complete'}
              </div>
              {open && (
                <div className="data-detail">
                  <div className="data-detail-grid">
                    <span>Distinct</span><b>{profile.unique.toLocaleString()}</b>
                    <span>Missing</span><b>{profile.missing.toLocaleString()} ({profile.missingPct.toFixed(1)}%)</b>
                    {profile.type === 'number' && <><span>Mean</span><b>{numberText(profile.mean)}</b></>}
                    {profile.type === 'number' && <><span>Median</span><b>{numberText(profile.median)}</b></>}
                    {profile.type === 'number' && <><span>Q1 – Q3</span><b>{numberText(profile.q1)} – {numberText(profile.q3)}</b></>}
                    {profile.type === 'number' && <><span>Outliers</span><b>{profile.outliers.toLocaleString()}</b></>}
                    {profile.type === 'date' && (() => {
                      const cadence = dateCadence(dataset.rows, column.name);
                      return (
                        <>
                          <span>Cadence</span>
                          <b>{cadence.medianDays === null ? '—' : `${Math.round(cadence.medianDays)} d median`}</b>
                          <span>Irregular gaps</span>
                          <b title={`Largest gap ${cadence.maxGapDays ?? 0} days`}>
                            {cadence.irregular.toLocaleString()} of {Math.max(0, cadence.distinct - 1)}
                          </b>
                        </>
                      );
                    })()}
                    {profile.strongest && (
                      <>
                        <span>Strongest link</span>
                        <b title={`Pearson r = ${profile.strongest.r.toFixed(3)}`}>
                          {profile.strongest.column} ({profile.strongest.r.toFixed(2)})
                        </b>
                      </>
                    )}
                  </div>
                  <div className="data-detail-head">
                    {profile.type === 'number' ? 'Distribution' : 'Most frequent values'}
                  </div>
                  <div className="data-top">
                    {profile.type === 'number'
                      ? numericDistribution(dataset.rows, column.name).map((bin) => (
                          <div
                            className="data-top-row"
                            key={bin.label}
                            title={`${bin.count.toLocaleString()} rows in ${bin.label}`}
                          >
                            <span className="data-top-label">{bin.label}</span>
                            <span className="data-top-track">
                              <span className="data-top-fill" style={{ width: `${bin.width}%` }} />
                            </span>
                            <span className="data-top-count">{bin.count.toLocaleString()}</span>
                          </div>
                        ))
                      : profile.topValues.map((entry) => (
                          <div className="data-top-row" key={entry.value} title={`${entry.count.toLocaleString()} rows · ${entry.pct.toFixed(1)}%`}>
                            <span className="data-top-label">{entry.value.length > 18 ? `${entry.value.slice(0, 17)}…` : entry.value}</span>
                            <span className="data-top-track">
                              <span className="data-top-fill" style={{ width: `${Math.max(2, entry.pct)}%` }} />
                            </span>
                            <span className="data-top-count">{entry.count.toLocaleString()}</span>
                          </div>
                        ))}
                  </div>
                </div>
              )}
              {column.calculated && editing && (
                <button
                  className={`data-remove ${confirming === column.name ? 'confirm' : ''}`}
                  onClick={() => {
                    if (confirming === column.name) {
                      onRemoveColumn(column.name);
                      setConfirming(null);
                    } else {
                      setConfirming(column.name);
                    }
                  }}
                  onBlur={() => setConfirming((current) => (current === column.name ? null : current))}
                >
                  {confirming === column.name ? 'Confirm remove' : 'Remove'}
                </button>
              )}
            </div>
          );
        })}
        {!columns.length && <div className="data-empty">No columns match “{query}”.</div>}

        <div className="lineage">
          <button className="lineage-head" onClick={onAddReference} title="Load a reference table to append">
            <span className="lineage-caret">＋</span>
            Reference tables
            <span className="lineage-count">{tables.length ? tables.map((table) => table.name).join(', ') : 'none loaded'}</span>
          </button>
        </div>

        <div className="lineage">
          <button className="lineage-head" onClick={() => setShowLineage((value) => !value)} aria-expanded={showLineage}>
            <span className="lineage-caret">{showLineage ? '▾' : '▸'}</span>
            Lineage
            <span className="lineage-count">{lineage.steps.length} step{lineage.steps.length === 1 ? '' : 's'}</span>
          </button>
          {showLineage && (
            <ol className="lineage-steps">
              {lineage.steps.map((step) => (
                <li key={step.id} className={`lineage-step ${step.kind}`}>
                  <span className="lineage-label">{step.label}</span>
                  <span className="lineage-detail">{step.detail}</span>
                </li>
              ))}
            </ol>
          )}
          <div className="fp-note">
            Preparation steps are derived from the analysis document itself: the source table, each calculated column with its
            formula, and any active filters. Reopening an <code>.asteron</code> file re-derives every column from these stored
            formulas, so the history is reproducible rather than a separate log.
          </div>
        </div>
      </div>
    </aside>
  );
}

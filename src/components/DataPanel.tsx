import { useMemo, useState } from 'react';
import type { Column, Dataset, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  dataset: Dataset;
  editing: boolean;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
  onAddColumn: () => void;
  onRemoveColumn: (name: string) => void;
};

function numberText(value: number) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return String(Math.round(value * 100) / 100);
}

function profile(column: Column, dataset: Dataset) {
  let empty = 0;
  let min = Infinity;
  let max = -Infinity;
  const distinct = new Set<string>();
  for (const row of dataset.rows) {
    const value = row[column.name];
    if (value === null || value === undefined || value === '') {
      empty++;
      continue;
    }
    if (column.type === 'number') {
      const n = Number(value);
      if (Number.isFinite(n)) {
        min = Math.min(min, n);
        max = Math.max(max, n);
      }
    } else {
      distinct.add(String(value));
    }
  }
  if (column.type === 'number') {
    return `${numberText(min)} – ${numberText(max)} · ${empty.toLocaleString()} empty`;
  }
  if (column.type === 'date') {
    const dates = Array.from(distinct).sort();
    return `${dates[0]?.slice(0, 10) ?? '—'} – ${dates[dates.length - 1]?.slice(0, 10) ?? '—'} · ${empty.toLocaleString()} empty`;
  }
  return `${distinct.size.toLocaleString()} distinct · ${empty.toLocaleString()} empty`;
}

export default function DataPanel({ dataset, editing, onTab, onClose, onAddColumn, onRemoveColumn }: Props) {
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  const profiles = useMemo(
    () => Object.fromEntries(dataset.columns.map((column) => [column.name, profile(column, dataset)])),
    [dataset]
  );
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
        {columns.map((column) => (
          <div className="data-col" key={column.name}>
            <div className="data-col-top">
              <span className="data-col-name" title={column.name}>{column.name}</span>
              {column.calculated && <span className="data-calc" title="Calculated column">ƒ</span>}
              <span className={`data-type ${column.type}`}>{column.type}</span>
            </div>
            {column.calculated && column.formula && <div className="data-formula">{column.formula}</div>}
            <div className="data-profile">{profiles[column.name]}</div>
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
        ))}
        {!columns.length && <div className="data-empty">No columns match “{query}”.</div>}
        <div className="fp-note">Calculated columns are stored with the analysis and can be used anywhere a source column can.</div>
      </div>
    </aside>
  );
}

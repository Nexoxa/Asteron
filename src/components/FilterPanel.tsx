import { useMemo, useState } from 'react';
import type { Column, Dataset, FilterMap, SideTab } from '../lib/types';
import { activeFilterCount } from '../lib/data';
import { extent } from '../lib/scale';
import SideTabs from './SideTabs';

type Props = {
  dataset: Dataset;
  filters: FilterMap;
  onChange: (col: string, filter: FilterMap[string]) => void;
  onReset: () => void;
  onClose: () => void;
  onTab: (tab: SideTab) => void;
  detailCount: number;
};

function DualRange({
  col,
  filter,
  bounds,
  onChange,
}: {
  col: Column;
  filter: FilterMap[string];
  bounds: [number, number];
  onChange: (f: FilterMap[string]) => void;
}) {
  if (filter.kind !== 'range') return null;
  const span = bounds[1] - bounds[0] || 1;
  const loV = Math.min(filter.min, filter.max);
  const hiV = Math.max(filter.min, filter.max);
  const left = ((loV - bounds[0]) / span) * 100;
  const right = 100 - ((hiV - bounds[0]) / span) * 100;
  const step = Number.isInteger(bounds[0]) && Number.isInteger(bounds[1]) ? 1 : span / 400;

  return (
    <div className="dual-wrap">
      <div className="dual">
        <div className="dual-track" />
        <div className="dual-fill" style={{ left: `${Math.max(0, left)}%`, right: `${Math.max(0, right)}%` }} />
        <input type="range" min={bounds[0]} max={bounds[1]} step={step} value={loV}
          onChange={(e) => onChange({ kind: 'range', min: Math.min(Number(e.target.value), filter.max), max: filter.max, includeNull: false })}
          aria-label={`${col.name} minimum`} />
        <input type="range" min={bounds[0]} max={bounds[1]} step={step} value={hiV}
          onChange={(e) => onChange({ kind: 'range', min: filter.min, max: Math.max(Number(e.target.value), filter.min), includeNull: false })}
          aria-label={`${col.name} maximum`} />
      </div>
      <div className="dual-labels">
        <span>{formatNum(loV)}</span>
        <span>{formatNum(hiV)}</span>
      </div>
    </div>
  );
}

function formatNum(v: number) {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
  if (abs >= 1e3) return `${Math.round(v / 100) / 10}k`;
  return String(Math.round(v * 100) / 100);
}

export default function FilterPanel({ dataset, filters, onChange, onReset, onClose, onTab, detailCount }: Props) {
  const [query, setQuery] = useState('');
  const cols = dataset.columns.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()));
  const activeCount = activeFilterCount(filters, dataset);

  const counts = useMemo(() => {
    const map: Record<string, Map<string, number>> = {};
    for (const c of dataset.columns) {
      if (c.type !== 'string') continue;
      const m = new Map<string, number>();
      for (const r of dataset.rows) {
        const v = String(r[c.name] ?? '');
        m.set(v, (m.get(v) ?? 0) + 1);
      }
      map[c.name] = m;
    }
    return map;
  }, [dataset]);

  const bounds = useMemo(() => {
    const map: Record<string, [number, number]> = {};
    for (const c of dataset.columns) {
      if (c.type !== 'number') continue;
      map[c.name] = extent(dataset.rows.map((r) => Number(r[c.name])).filter((v) => Number.isFinite(v)));
    }
    return map;
  }, [dataset]);

  return (
    <aside className="filter-panel">
      <SideTabs active="filters" onTab={onTab} detailCount={detailCount} onReset={onReset} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Filter panel</span>
        <span className="fp-count">{activeCount ? `${activeCount} active` : 'none active'}</span>
      </div>
      <div className="fp-body">
        <input className="fp-search" placeholder="Type to search filters" value={query} onChange={(e) => setQuery(e.target.value)} />
        {cols.map((col) => {
          const f = filters[col.name];
          if (!f) {
            return (
              <div className="fp-col fp-col-disabled" key={col.name}>
                <div className="fp-col-head"><span className="fp-col-name">{col.name}</span><span className="fp-type">too many values</span></div>
              </div>
            );
          }
          const vc = counts[col.name];
          return (
            <details key={col.name} className="fp-col" open={col.type === 'number' || (vc ? vc.size <= 12 : false)}>
              <summary>
                <span className="fp-col-name">{col.name}</span>
                <span className="fp-type">{col.type === 'number' ? '123' : col.type === 'date' ? 'date' : 'abc'}</span>
              </summary>
              <div className="fp-values">
                {f.kind === 'range' && <DualRange col={col} filter={f} bounds={bounds[col.name] ?? [0, 1]} onChange={(nf) => onChange(col.name, nf)} />}
                {f.kind === 'date' && (
                  <div className="fp-dates">
                    <label>From<input type="date" value={f.from} onChange={(e) => onChange(col.name, { ...f, from: e.target.value, includeEmpty: false })} /></label>
                    <label>To<input type="date" value={f.to} onChange={(e) => onChange(col.name, { ...f, to: e.target.value, includeEmpty: false })} /></label>
                  </div>
                )}
                {f.kind === 'values' && (
                  <>
                    <div className="fp-all">
                      <label>
                        <input type="checkbox" checked={f.values.length === (vc?.size ?? 0)}
                          onChange={(e) => onChange(col.name, { kind: 'values', values: e.target.checked ? Array.from(vc?.keys() ?? []) : [] })} />
                        (All)
                      </label>
                    </div>
                    {Array.from(vc?.keys() ?? []).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((v) => (
                      <label key={v} className="fp-check">
                        <input type="checkbox" checked={f.values.includes(v)}
                          onChange={(e) => onChange(col.name, { kind: 'values', values: e.target.checked ? [...f.values, v] : f.values.filter((x) => x !== v) })} />
                        <span className="fp-check-label">{v === '' ? '(empty)' : v}</span>
                        <span className="fp-n">{vc?.get(v)}</span>
                      </label>
                    ))}
                  </>
                )}
              </div>
            </details>
          );
        })}
        <div className="fp-note">Text columns with more than 200 distinct values are filtered with marking instead of a checkbox list.</div>
      </div>
    </aside>
  );
}

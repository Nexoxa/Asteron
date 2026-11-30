import { useMemo } from 'react';
import { compareSelection } from '../lib/selection';
import type { Column, Row, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
  onClearMarking: () => void;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

function value(v: any, type: Column['type']) {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'number') {
    const n = Number(v);
    return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  }
  return String(v);
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${Math.round(value / 1e5) / 10}M`;
  if (abs >= 1e3) return `${Math.round(value / 100) / 10}k`;
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export default function DetailsPanel({ rows, columns, marked, onClearMarking, onTab, onClose }: Props) {
  const details = rows.filter((r) => marked.has(Number(r.__id)));
  const visible = details.slice(0, 250);
  const comparison = useMemo(
    () => (details.length ? compareSelection(rows, marked, columns) : []),
    [rows, marked, columns, details.length]
  );
  const share = rows.length ? (details.length / rows.length) * 100 : 0;

  return (
    <aside className="filter-panel details-panel">
      <SideTabs active="details" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Details-on-demand</span>
        <span className="fp-count">{details.length.toLocaleString()} marked</span>
      </div>
      <div className="fp-body details-body">
        {!details.length ? (
          <div className="details-empty">Mark items in any visualization to list their data rows here.</div>
        ) : (
          <>
            <div className="selection-card">
              <div className="selection-head">
                <span className="selection-share">
                  {share < 10 ? share.toFixed(1) : Math.round(share)}% of the {rows.length.toLocaleString()} filtered rows
                </span>
                <button className="link-btn" onClick={onClearMarking}>Clear marking</button>
              </div>
              <div className="selection-compare-wrap">
                <table className="mini-table selection-compare">
                  <thead>
                    <tr><th>Numeric column</th><th>Marked mean</th><th>Unmarked mean</th></tr>
                  </thead>
                  <tbody>
                    {comparison.map((measure) => (
                      <tr key={measure.name}>
                        <td title={measure.name}>{measure.name}</td>
                        <td className="num" title={`${measure.marked.count.toLocaleString()} rows · sum ${fmt(measure.marked.sum)}`}>
                          {fmt(measure.marked.mean)}
                        </td>
                        <td className="num" title={`${measure.unmarked.count.toLocaleString()} rows · sum ${fmt(measure.unmarked.sum)}`}>
                          {fmt(measure.unmarked.mean)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <table className="details-table">
            <thead>
              <tr>
                <th className="rownum">#</th>
                {columns.map((c) => <th key={c.name}>{c.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => (
                <tr key={Number(r.__id)}>
                  <td className="rownum">{i + 1}</td>
                  {columns.map((c) => (
                    <td key={c.name} title={String(r[c.name] ?? '')}>{value(r[c.name], c.type)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
        {details.length > visible.length && (
          <div className="details-more">Showing the first {visible.length} of {details.length.toLocaleString()} marked rows.</div>
        )}
      </div>
      <div className="fp-note details-note">
        Details follow marking across every page; filters still apply. The comparison table contrasts the marked rows with
        the rest of the filtered rows.
      </div>
    </aside>
  );
}

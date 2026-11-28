import type { Column, Row, SideTab } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  marked: Set<number>;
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

export default function DetailsPanel({ rows, columns, marked, onTab, onClose }: Props) {
  const details = rows.filter((r) => marked.has(Number(r.__id)));
  const visible = details.slice(0, 250);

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
        )}
        {details.length > visible.length && (
          <div className="details-more">Showing the first {visible.length} of {details.length.toLocaleString()} marked rows.</div>
        )}
      </div>
      <div className="fp-note details-note">Details follow marking across every page; filters still apply.</div>
    </aside>
  );
}

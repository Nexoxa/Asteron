import { useMemo, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt } from '../lib/scale';
import { Hint, markProps } from './primitives';

export default function GraphicalTable({ rows, spec, marked, onMark, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const agg = spec.agg ?? 'sum';
  const [sort, setSort] = useState<{ key: 'label' | 'value'; dir: 1 | -1 }>({ key: 'value', dir: -1 });

  const p = useMemo(() => (xName ? pivot(rows, xName, undefined, yName, agg) : null), [rows, xName, yName, agg]);
  if (!xName || !p) return <Hint text="Choose a row dimension (X) and a measure (Y)." />;

  const total = p.grand || 1;
  const max = Math.max(1, ...p.rowKeys.map((k) => p.rowTotals[k] ?? 0));
  const ordered = [...p.rowKeys].sort((a, b) => {
    if (sort.key === 'label') return a.localeCompare(b, undefined, { numeric: true }) * sort.dir;
    return ((p.rowTotals[a] ?? 0) - (p.rowTotals[b] ?? 0)) * sort.dir;
  });
  const toggle = (key: 'label' | 'value') =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'label' ? 1 : -1 }));
  const money = /(sales|profit|revenue|value|cost|price|amount|goal)/i.test(yName ?? '');

  return (
    <div className="xtable graphical" style={{ maxHeight: height }}>
      <table>
        <thead>
          <tr>
            <th className="dim" onClick={() => toggle('label')}>{xName} {sort.key === 'label' ? (sort.dir === 1 ? '▲' : '▼') : ''}</th>
            <th onClick={() => toggle('value')}>{agg}({yName}) {sort.key === 'value' ? (sort.dir === 1 ? '▲' : '▼') : ''}</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((k) => {
            const v = p.rowTotals[k] ?? 0;
            const ids = rows.filter((r) => String(r[xName]) === k).map((r) => Number(r.__id));
            const isMarked = ids.some((id) => marked.has(id));
            return (
              <tr key={k} className={isMarked ? 'marked' : ''} {...markProps(`${k}: ${fmt(v)}`, (additive) => onMark(ids, additive), 'row')} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)} title={`${k}: ${fmt(v)}`}>
                <td className="dim">{k}</td>
                <td className="bar-cell">
                  <span className="gt-bar" style={{ width: `${Math.max(0, (v / max) * 100)}%` }} />
                  <span className="gt-val">{fmt(v, { compact: Math.abs(v) >= 100000, money })}</span>
                </td>
                <td className="num">{((v / total) * 100).toFixed(1)}%</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className="dim">Total</td>
            <td className="num total">{fmt(p.grand, { compact: true, money })}</td>
            <td className="num total">100%</td>
          </tr>
        </tfoot>
      </table>
      <div className="xtable-foot">{p.rowKeys.length} rows · bar width relative to the largest value</div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt, safeMax, safeMin } from '../lib/scale';
import { ramp } from '../lib/colors';
import { Hint, markProps } from './primitives';

const moneyFor = (name?: string) => !!name && /(sales|profit|revenue|value|cost|price|amount|assets)/i.test(name);

export default function CrossTable({ rows, spec, marked, onMark, height }: ChartProps) {
  const rowName = spec.x;
  const agg = spec.agg ?? 'sum';
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: '__total', dir: -1 });

  const p = useMemo(() => (rowName ? pivot(rows, rowName, spec.colorBy, spec.y, agg) : null), [rows, rowName, spec.colorBy, spec.y, agg]);
  if (!rowName || !p) return <Hint text="Choose a row dimension (X) and a measure (Y)." />;

  const cols = p.colKeys.length ? p.colKeys : ['All'];
  const sortedRows = [...p.rowKeys].sort((a, b) => {
    const av = sort.key === '__total' ? p.rowTotals[a] : sort.key === '__label' ? a : p.cells[a]?.[sort.key] ?? 0;
    const bv = sort.key === '__total' ? p.rowTotals[b] : sort.key === '__label' ? b : p.cells[b]?.[sort.key] ?? 0;
    return (av > bv ? 1 : av < bv ? -1 : 0) * sort.dir;
  });
  const allValues = p.rowKeys.flatMap((r) => cols.map((c) => p.cells[r]?.[c] ?? 0));
  const min = Math.min(safeMin(allValues, 0), 0);
  const max = Math.max(safeMax(allValues, 1), 1);
  const money = moneyFor(spec.y);
  const cell = (v: number, shade: boolean, key: string) => (
    <td
      key={key}
      className="num"
      style={shade ? { background: ramp((v - min) / (max - min || 1)), color: (v - min) / (max - min || 1) > 0.14 && (v - min) / (max - min || 1) < 0.86 ? '#2b323b' : '#fff' } : undefined}
    >
      {fmt(v, { compact: Math.abs(v) >= 100000, money })}
    </td>
  );

  const clickHeader = (key: string) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));

  return (
    <div className="xtable" style={{ maxHeight: height }}>
      <table>
        <thead>
          <tr>
            <th onClick={() => clickHeader('__label')} className="dim">
              {rowName} {sort.key === '__label' ? (sort.dir === 1 ? '▲' : '▼') : ''}
            </th>
            {cols.map((c) => (
              <th key={c} onClick={() => clickHeader(c)}>
                {c} {sort.key === c ? (sort.dir === 1 ? '▲' : '▼') : ''}
              </th>
            ))}
            <th onClick={() => clickHeader('__total')}>
              Total {sort.key === '__total' ? (sort.dir === 1 ? '▲' : '▼') : ''}
            </th>
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((r) => {
            const markedRow = rows.some((rw) => String(rw[rowName]) === r && marked.has(Number(rw.__id)));
            const ids = rows.filter((rw) => String(rw[rowName]) === r).map((rw) => Number(rw.__id));
            return (
              <tr
                key={r}
                className={markedRow ? 'marked' : ''}
                {...markProps(r, (additive) => onMark(ids, additive), 'row')}
                onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}
              >
                <td className="dim">{r}</td>
                {cols.map((c) => cell(p.cells[r]?.[c] ?? 0, !!spec.colorBy, c))}
                <td className="num total">{fmt(p.rowTotals[r] ?? 0, { compact: true, money })}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className="dim">Total</td>
            {cols.map((c) => (
              <td key={c} className="num total">{fmt(p.colTotals[c] ?? 0, { compact: true, money })}</td>
            ))}
            <td className="num total">{fmt(p.grand, { compact: true, money })}</td>
          </tr>
        </tfoot>
      </table>
      <div className="xtable-foot">
        {spec.agg ?? 'sum'}({spec.y ?? 'rows'}) across {p.rowKeys.length} {rowName.toLowerCase()} groups · click a row to mark
      </div>
    </div>
  );
}

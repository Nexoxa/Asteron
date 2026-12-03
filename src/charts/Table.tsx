import { useMemo, useState } from 'react';
import type { ChartProps, ColType } from '../lib/types';
import { markProps } from './primitives';

const MAX_ROWS = 500;

function cell(v: any, type: ColType) {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'number') {
    const n = Number(v);
    return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  }
  return String(v);
}

export default function Table({ rows, columns, marked, onMark, height }: ChartProps) {
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const { col, dir } = sort;
    const type = columns.find((c) => c.name === col)?.type;
    return [...rows].sort((a, b) => {
      const av = a[col];
      const bv = b[col];
      if (av === bv) return 0;
      if (av === null || av === undefined || av === '') return 1;
      if (bv === null || bv === undefined || bv === '') return -1;
      if (type === 'number') return (Number(av) - Number(bv)) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [rows, columns, sort]);

  const visible = sorted.slice(0, MAX_ROWS);

  return (
    <div className="data-table" style={{ maxHeight: height }}>
      <table>
        <thead>
          <tr>
            <th className="rownum">#</th>
            {columns.map((c) => (
              <th
                key={c.name}
                onClick={() => setSort((s) => (s?.col === c.name ? { col: c.name, dir: s.dir === 1 ? -1 : 1 } : { col: c.name, dir: 1 }))}
              >
                {c.name}
                <span className="sort-mark">{sort?.col === c.name ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => {
            const id = Number(r.__id);
            return (
              <tr
                key={id}
                className={marked.has(id) ? 'marked' : ''}
                {...markProps(
                  columns.slice(0, 3).map((c) => `${c.name} ${cell(r[c.name], c.type)}`).join(', ') || `Row ${i + 1}`,
                  (additive) => onMark([id], additive),
                  'row'
                )}
              >
                <td className="rownum">{i + 1}</td>
                {columns.map((c) => (
                  <td key={c.name} className={c.type === 'number' ? 'num' : ''} title={String(r[c.name] ?? '')}>
                    {cell(r[c.name], c.type)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!visible.length && <div className="data-table-empty">No rows match the filters.</div>}
      <div className="data-table-foot">
        {visible.length < sorted.length ? `First ${visible.length} of ${sorted.length.toLocaleString()} rows` : `${sorted.length.toLocaleString()} rows`}
        {' · click a row to mark · shift-click to add'}
      </div>
    </div>
  );
}

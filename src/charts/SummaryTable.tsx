import { useMemo, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { aggValue } from '../lib/agg';
import { fmt, median } from '../lib/scale';
import { stdDev } from '../lib/stats';
import { Hint, markProps } from './primitives';

type Stats = { count: number; sum: number; avg: number; min: number; max: number; med: number; sd: number };
type SortKey = 'label' | keyof Stats;

function statsFor(rows: ChartProps['rows'], col: string): Stats {
  const nums = rows.map((r) => Number(r[col])).filter((v) => Number.isFinite(v));
  return {
    count: rows.length,
    sum: aggValue(rows, col, 'sum'),
    avg: aggValue(rows, col, 'avg'),
    min: nums.length ? Math.min(...nums) : 0,
    max: nums.length ? Math.max(...nums) : 0,
    med: nums.length ? median(nums) : 0,
    sd: stdDev(nums),
  };
}

export default function SummaryTable({ rows, spec, marked, onMark, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'sum', dir: -1 });

  const model = useMemo(() => {
    if (!xName || !yName) return null;
    const groups = new Map<string, ChartProps['rows']>();
    for (const r of rows) {
      const k = String(r[xName] ?? '(empty)');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(r);
    }
    const list = Array.from(groups.entries()).map(([label, rs]) => ({ label, ids: rs.map((r) => Number(r.__id)), stats: statsFor(rs, yName) }));
    return { list, total: statsFor(rows, yName) };
  }, [rows, xName, yName]);

  if (!xName || !yName || !model) return <Hint text="Choose a row dimension (X) and a numeric measure (Y)." />;

  const sorted = [...model.list].sort((a, b) => {
    if (sort.key === 'label') return a.label.localeCompare(b.label, undefined, { numeric: true }) * sort.dir;
    return (a.stats[sort.key] - b.stats[sort.key]) * sort.dir;
  });
  const money = /(sales|profit|revenue|value|cost|price|amount|goal)/i.test(yName);
  const columns: { key: SortKey; label: string }[] = [
    { key: 'count', label: 'Count' },
    { key: 'sum', label: 'Sum' },
    { key: 'avg', label: 'Average' },
    { key: 'min', label: 'Min' },
    { key: 'med', label: 'Median' },
    { key: 'sd', label: 'Std dev' },
    { key: 'max', label: 'Max' },
  ];
  const toggle = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));

  return (
    <div className="xtable" style={{ maxHeight: height }}>
      <table>
        <thead>
          <tr>
            <th className="dim" onClick={() => toggle('label')}>{xName} {sort.key === 'label' ? (sort.dir === 1 ? '▲' : '▼') : ''}</th>
            {columns.map((c) => (
              <th key={c.key} onClick={() => toggle(c.key)}>
                {c.label} {sort.key === c.key ? (sort.dir === 1 ? '▲' : '▼') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((g) => {
            const isMarked = g.ids.some((id) => marked.has(id));
            return (
              <tr key={g.label} className={isMarked ? 'marked' : ''} {...markProps(`${g.label}: ${g.stats.count} rows`, (additive) => onMark(g.ids, additive), 'row')} onClick={(event) => onMark(g.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
                <td className="dim">{g.label}</td>
                {columns.map((c) => (
                  <td key={c.key} className="num">
                    {c.key === 'count' ? g.stats.count : fmt(g.stats[c.key] as number, { compact: Math.abs(g.stats[c.key] as number) >= 100000, money })}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className="dim">All rows</td>
            {columns.map((c) => (
              <td key={c.key} className="num total">
                {c.key === 'count' ? model.total.count : fmt(model.total[c.key] as number, { compact: Math.abs(model.total[c.key] as number) >= 100000, money })}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <div className="xtable-foot">{`${model.list.length} groups · statistics for ${yName}`}</div>
    </div>
  );
}

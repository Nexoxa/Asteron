import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { aggValue } from '../lib/agg';
import { fmt, niceMax } from '../lib/scale';
import { ChartWrap, Hint, markProps } from './primitives';

export default function Bullet({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const catName = spec.x;
  const actualName = spec.y;
  const targetName = spec.sizeBy;
  const agg = spec.agg ?? 'sum';

  const bars = useMemo(() => {
    if (!catName || !actualName) return [];
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const k = String(r[catName] ?? '(empty)');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(r);
    }
    return Array.from(groups.entries())
      .map(([label, rs]) => {
        const actual = aggValue(rs, actualName, agg);
        const target = targetName ? aggValue(rs, targetName, agg) : actual * 1.1;
        return { label, actual, target, ids: rs.map((r) => Number(r.__id)) };
      })
      .sort((a, b) => b.actual - a.actual);
  }, [rows, catName, actualName, targetName, agg]);

  if (!catName || !actualName) return <Hint text="Choose a category (X), an actual measure (Y) and optionally a target measure (Size by)." />;

  const margins = { l: 110, r: 54, t: 16, b: 26 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(30, height - margins.t - margins.b);
  const maxVal = niceMax(Math.max(1, ...bars.map((b) => Math.max(b.actual, b.target))) * 1.04);
  const band = ph / Math.max(1, bars.length);
  const barH = Math.min(26, band * 0.44);
  const X = (v: number) => margins.l + (v / maxVal) * pw;

  return (
    <ChartWrap>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#ffffff" stroke="#e4e9ee" />
        {[
          { from: 0, to: 0.6, fill: '#f7f9fa' },
          { from: 0.6, to: 0.8, fill: '#eef2f4' },
          { from: 0.8, to: 1, fill: '#e6ecef' },
        ].map((b, i) => (
          <rect key={i} x={X(maxVal * b.from)} y={margins.t} width={X(maxVal * b.to) - X(maxVal * b.from)} height={ph} fill={b.fill} />
        ))}

        {bars.map((b, i) => {
          const center = margins.t + band * i + band / 2;
          const top = center - barH / 2;
          const isMarked = b.ids.some((id) => marked.has(id));
          const met = b.actual >= b.target;
          return (
            <g key={b.label} style={{ cursor: 'pointer' }} {...markProps(`${b.label}: actual ${fmt(b.actual)}, target ${fmt(b.target)}`, (additive) => onMark(b.ids, additive))} onClick={(event) => onMark(b.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${b.label}\nactual ${fmt(b.actual)}\ntarget ${fmt(b.target)}\n${((b.actual / (b.target || 1)) * 100).toFixed(0)}% of target`}</title>
              <text x={margins.l - 8} y={center + 3} textAnchor="end" fontSize={10} fill="#46505b">
                {b.label.length > 16 ? b.label.slice(0, 15) + '…' : b.label}
              </text>
              <rect x={margins.l} y={top} width={Math.max(1, X(b.actual) - margins.l)} height={barH}
                fill={met ? '#2ba3ae' : '#5578b5'} fillOpacity={isMarked ? 1 : 0.88}
                stroke={isMarked ? '#1c2430' : 'none'} strokeWidth={1.2} />
              <line x1={X(b.target)} x2={X(b.target)} y1={top - 4} y2={top + barH + 4} stroke="#1c2430" strokeWidth={2.4} />
              <text x={Math.min(width - 6, X(b.actual) + 5)} y={center + 3} fontSize={9.5} fill="#3c454f">
                {fmt(b.actual, { compact: Math.abs(b.actual) >= 100000 })}
              </text>
            </g>
          );
        })}

        {[0, 0.5, 1].map((t) => (
          <text key={t} x={X(maxVal * t)} y={height - 10} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'} fontSize={9} fill="#8a939d">
            {fmt(maxVal * t, { compact: true })}
          </text>
        ))}
        <text x={margins.l + 4} y={margins.t + 11} fontSize={8.5} fill="#8a939d">
          {`bar = ${agg}(${actualName}) · line = ${targetName ? `${agg}(${targetName})` : 'derived target'}`}
        </text>
      </svg>
    </ChartWrap>
  );
}

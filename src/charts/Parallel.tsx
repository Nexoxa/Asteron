import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { extent } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend } from './primitives';

export default function Parallel({ rows, columns, spec, marked, width, height }: ChartProps) {
  const axes = useMemo(
    () =>
      columns
        .filter((c) => c.type === 'number')
        .map((c) => c.name)
        .filter((n) => !/^(latitude|longitude|lat|lon|customer id|order id|zip|postal)/i.test(n))
        .slice(0, 6),
    [columns]
  );
  const colorName = spec.colorBy;

  const data = useMemo(() => {
    if (axes.length < 2) return [];
    const step = Math.max(1, Math.floor(rows.length / 260));
    const out = [];
    for (let i = 0; i < rows.length; i += step) out.push(rows[i]);
    return out;
  }, [rows, axes]);

  const bounds = useMemo(
    () => axes.map((a) => extent(rows.map((r) => Number(r[a])).filter((v) => Number.isFinite(v)))),
    [axes, rows]
  );
  const groups = useMemo(() => {
    if (!colorName) return [];
    return Array.from(new Set(data.map((d) => String(d[colorName])))).sort();
  }, [data, colorName]);
  const colors = useMemo(() => colorMap(groups), [groups]);

  if (axes.length < 2) return <Hint text="Parallel coordinates needs at least two numeric columns." />;

  const margins = { l: 40, r: groups.length ? 112 : 30, t: 34, b: 26 };
  const pw = Math.max(20, width - margins.l - margins.r);
  const ph = Math.max(20, height - margins.t - margins.b);
  const X = (i: number) => margins.l + (pw / Math.max(1, axes.length - 1)) * i;
  const Y = (colIdx: number, v: number) => {
    const [lo, hi] = bounds[colIdx];
    return margins.t + ph - ((v - lo) / (hi - lo || 1)) * ph;
  };
  const legend = groups.map((g) => ({ label: g, color: colors[g] }));
  const hasMarks = marked.size > 0;

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        {axes.map((a, i) => (
          <g key={a}>
            <line x1={X(i)} x2={X(i)} y1={margins.t} y2={margins.t + ph} stroke="#c7ccd3" />
            <text x={X(i)} y={margins.t - 10} textAnchor={i === 0 ? 'start' : i === axes.length - 1 ? 'end' : 'middle'} fontSize={8.8} fill="#46505b"
              transform={`rotate(-24, ${X(i)}, ${margins.t - 10})`}>
              {a.length > 14 ? a.slice(0, 13) + '…' : a}
            </text>
            <text x={X(i)} y={margins.t + ph + 13} textAnchor="middle" fontSize={8.5} fill="#8a919b">{`${(Math.abs(bounds[i][1]) >= 1000 ? 'k' : '')}${Math.round(bounds[i][0])}–${Math.round(bounds[i][1])}`}</text>
          </g>
        ))}
        {data.map((r) => {
          const isMarked = marked.has(Number(r.__id));
          const color = colorName ? colors[String(r[colorName])] : '#2ba3ae';
          const pts = axes.map((a, i) => {
            const v = Number(r[a]);
            return Number.isFinite(v) ? `${X(i)},${Y(i, v)}` : null;
          });
          if (pts.some((p) => !p)) return null;
          return (
            <polyline
              key={r.__id}
              points={pts.join(' ')}
              fill="none"
              stroke={isMarked ? '#1c2430' : color}
              strokeWidth={isMarked ? 2.4 : 1}
              opacity={hasMarks ? (isMarked ? 0.95 : 0.07) : 0.14}
            />
          );
        })}
      </svg>
    </ChartWrap>
  );
}

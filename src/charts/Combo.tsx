import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt, linTicks, niceMax } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

export default function Combo({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const barName = spec.y;
  const lineName = spec.sizeBy;
  const agg = spec.agg ?? 'sum';

  const model = useMemo(() => (xName ? pivot(rows, xName, undefined, barName, agg) : null), [rows, xName, barName, agg]);
  const line = useMemo(() => (xName && lineName ? pivot(rows, xName, undefined, lineName, 'sum') : null), [rows, xName, lineName]);

  if (!xName || !barName) return <Hint text="Choose a category (X), a bar measure (Y) and a line measure (Size by)." />;
  if (!model) return <Hint text="Nothing to plot." />;

  const margins = { l: 58, r: line ? 58 : 20, t: 14, b: 54 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const barsMax = niceMax(Math.max(1, ...model.rowKeys.map((k) => model.rowTotals[k] ?? 0)));
  const lineVals = line ? model.rowKeys.map((k) => line.rowTotals[k] ?? 0) : [];
  const lineMax = niceMax(Math.max(1, ...lineVals));
  const band = pw / Math.max(1, model.rowKeys.length);
  const Y = (v: number) => margins.t + ph - (v / barsMax) * ph;
  const Y2 = (v: number) => margins.t + ph - (v / lineMax) * ph;
  const ticks = linTicks(0, barsMax, 5);
  const color = colorMap(['bars'])['bars'];
  const points = model.rowKeys.map((k, i) => `${margins.l + band * i + band / 2},${Y2(line?.rowTotals[k] ?? 0)}`).join(' ');

  return (
    <ChartWrap legend={line ? <Legend items={[{ label: spec.y!, color }, { label: `${spec.sizeBy} (line)`, color: '#e8388f' }]} /> : undefined}>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">{fmt(t, { compact: true })}</text>
            {line && <text x={margins.l + pw + 8} y={Y2(t / barsMax * lineMax) + 3} fontSize={10} fill="#b03a74">{fmt(t / barsMax * lineMax, { compact: true })}</text>}
          </g>
        ))}
        {model.rowKeys.map((k, i) => {
          const v = model.rowTotals[k] ?? 0;
          const ids = rows.filter((r) => String(r[xName]) === k).map((r) => Number(r.__id));
          const isMarked = ids.some((id) => marked.has(id));
          return (
            <g key={k} style={{ cursor: 'pointer' }} {...markProps(`${k}: ${fmt(v)}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${k}: ${fmt(v)}`}</title>
              <rect x={margins.l + band * i + band * 0.22} y={Y(v)} width={band * 0.56} height={Math.max(0, margins.t + ph - Y(v))} fill={color} opacity={isMarked ? 1 : 0.8} />
              <text x={margins.l + band * i + band / 2} y={margins.t + ph + 14} textAnchor="end" fontSize={9.5} fill="#46505b"
                transform={`rotate(-30, ${margins.l + band * i + band / 2}, ${margins.t + ph + 14})`}>
                {k.length > 13 ? k.slice(0, 12) + '…' : k}
              </text>
            </g>
          );
        })}
        {line && <polyline points={points} fill="none" stroke="#e8388f" strokeWidth={2} />}
        {line && model.rowKeys.map((k, i) => <circle key={k} cx={margins.l + band * i + band / 2} cy={Y2(line.rowTotals[k] ?? 0)} r={2.6} fill="#e8388f" />)}
        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">{xName}</text>
      </svg>
    </ChartWrap>
  );
}

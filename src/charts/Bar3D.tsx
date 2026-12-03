import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt, linTicks, niceMax } from '../lib/scale';
import { shade } from '../lib/colors';
import { ChartWrap, Hint, markProps } from './primitives';

export default function Bar3D({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const agg = spec.agg ?? 'sum';
  const p = useMemo(() => (xName && yName ? pivot(rows, xName, undefined, yName, agg) : null), [rows, xName, yName, agg]);

  if (!xName || !yName || !p) return <Hint text="Choose a category (X) and a measure (Y)." />;

  const margins = { l: 60, r: 26, t: 30, b: 58 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const values = p.rowKeys.map((k) => p.rowTotals[k] ?? 0);
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const top = hi > 0 ? niceMax(hi) : 0;
  const bottom = lo < 0 ? -niceMax(-lo) : 0;
  const span = top - bottom || 1;
  const band = pw / Math.max(1, p.rowKeys.length);
  const barW = Math.min(48, band * 0.52);
  const depth = Math.min(16, Math.max(7, band * 0.18));
  const Y = (v: number) => margins.t + ((top - v) / span) * ph;
  const zeroY = Y(0);
  const ticks = linTicks(bottom, top, 5);
  if (!ticks.some((t) => Math.abs(t) < 1e-9)) ticks.push(0);
  ticks.sort((a, b) => a - b);
  const color = '#2ba3ae';
  const spread = depth * 0.7;

  return (
    <ChartWrap>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfdfd" stroke="#e4e9ee" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke={Math.abs(t) < 1e-9 ? '#c9d3db' : '#eef1f4'} />
            <text x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={9.5} fill="#6a737e">
              {fmt(t, { compact: true })}
            </text>
          </g>
        ))}
        <line x1={margins.l} x2={margins.l + pw} y1={zeroY} y2={zeroY} stroke="#9ba7b2" strokeWidth={1} />

        {p.rowKeys.map((k, i) => {
          const v = p.rowTotals[k] ?? 0;
          const x = margins.l + band * i + (band - barW) / 2;
          const topY = Y(v);
          const capY = Math.min(topY, zeroY);
          const barH = Math.abs(topY - zeroY);
          const ids = rows.filter((r) => String(r[xName]) === k).map((r) => Number(r.__id));
          const isMarked = ids.some((id) => marked.has(id));
          const front = shade(color, isMarked ? 1 : 0.92);
          return (
            <g key={k} style={{ cursor: 'pointer' }} {...markProps(`${k}: ${fmt(v, { compact: true })}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${k}: ${fmt(v, { compact: true })}`}</title>
              <rect x={x} y={capY} width={barW} height={barH} fill={front} stroke={isMarked ? '#1c2430' : 'none'} strokeWidth={1.2} />
              {barH > 0.6 && (
                <>
                  <path
                    d={`M${x},${capY} L${x + spread},${capY - depth * 0.55} L${x + barW + spread},${capY - depth * 0.55} L${x + barW},${capY} Z`}
                    fill={shade(color, isMarked ? 1.18 : 1.12)}
                  />
                  <path
                    d={`M${x + barW},${capY} L${x + barW + spread},${capY - depth * 0.55} L${x + barW + spread},${capY + barH - depth * 0.55} L${x + barW},${capY + barH} Z`}
                    fill={shade(color, 0.7)}
                  />
                </>
              )}
              <text x={x + barW / 2} y={margins.t + ph + 14} textAnchor="end" fontSize={9} fill="#46505b"
                transform={`rotate(-30, ${x + barW / 2}, ${margins.t + ph + 14})`}>
                {k.length > 12 ? k.slice(0, 11) + '…' : k}
              </text>
            </g>
          );
        })}

        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10} fill="#46505b">
          {`${agg.toUpperCase()}(${yName})`}
        </text>
        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10} fill="#46505b">{xName}</text>
        {!p.rowKeys.length && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2} textAnchor="middle" fontSize={11} fill="#7a838f">No rows match the filters</text>
        )}
      </svg>
    </ChartWrap>
  );
}

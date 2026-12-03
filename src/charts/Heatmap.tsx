import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt } from '../lib/scale';
import { ramp } from '../lib/colors';
import { ChartWrap, Hint, markProps } from './primitives';

export default function Heatmap({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const rowName = spec.x;
  const colName = spec.colorBy;
  const valueName = spec.y;
  const agg = spec.agg ?? 'avg';

  const p = useMemo(() => (rowName ? pivot(rows, rowName, colName, valueName, agg) : null), [rows, rowName, colName, valueName, agg]);

  if (!rowName || !valueName || !p) return <Hint text="Choose a row category (X), a column category (Color by) and a measure (Y)." />;

  const margins = { l: 92, r: 24, t: 26, b: 30 };
  const cw = Math.max(1, (width - margins.l - margins.r) / Math.max(1, p.colKeys.length));
  const ch = Math.max(1, (height - margins.t - margins.b) / Math.max(1, p.rowKeys.length));
  const values = p.rowKeys.flatMap((r) => p.colKeys.map((c) => p.cells[r]?.[c] ?? 0));
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);

  return (
    <ChartWrap>
      <svg width={width} height={height} className="chart-svg">
        {p.colKeys.map((c, ci) => (
          <text key={c} x={margins.l + ci * cw + cw / 2} y={16} textAnchor="middle" fontSize={9.5} fill="#46505b">
            {c.length > Math.max(4, cw / 6) ? c.slice(0, Math.max(3, Math.floor(cw / 6))) + '…' : c}
          </text>
        ))}
        {p.rowKeys.map((r, ri) => (
          <text key={r} x={margins.l - 6} y={margins.t + ri * ch + ch / 2 + 3} textAnchor="end" fontSize={9.5} fill="#46505b">
            {r.length > 16 ? r.slice(0, 15) + '…' : r}
          </text>
        ))}
        {p.rowKeys.map((r, ri) =>
          p.colKeys.map((c, ci) => {
            const v = p.cells[r]?.[c] ?? 0;
            const t = (v - min) / (max - min || 1);
            const ids = rows.filter((rw) => String(rw[rowName]) === r && (!colName || String(rw[colName]) === c)).map((rw) => Number(rw.__id));
            const isMarked = ids.some((id) => marked.has(id));
            return (
              <g key={`${r}-${c}`} style={{ cursor: 'pointer' }} {...markProps(`${r} · ${c}: ${fmt(v, { compact: true })}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
                <title>{`${r} · ${c}: ${fmt(v, { compact: true })}`}</title>
                <rect x={margins.l + ci * cw + 0.5} y={margins.t + ri * ch + 0.5} width={Math.max(0, cw - 1)} height={Math.max(0, ch - 1)}
                  fill={ramp(t)} stroke={isMarked ? '#1c2430' : 'rgba(255,255,255,.7)'} strokeWidth={isMarked ? 2 : 1} />
                {cw > 54 && ch > 20 && (
                  <text x={margins.l + ci * cw + cw / 2} y={margins.t + ri * ch + ch / 2 + 3} textAnchor="middle" fontSize={9} fill={t > 0.14 && t < 0.86 ? '#2b323b' : '#ffffff'} pointerEvents="none">
                    {fmt(v, { compact: true })}
                  </text>
                )}
              </g>
            );
          })
        )}
        <defs>
          <linearGradient id="heat-legend" x1="0" y1="0" x2="1" y2="0">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <stop key={t} offset={`${t * 100}%`} stopColor={ramp(t)} />
            ))}
          </linearGradient>
        </defs>
        <rect x={margins.l} y={height - 16} width={Math.min(220, width - margins.l - 60)} height={7} fill="url(#heat-legend)" stroke="#d8dce2" />
        <text x={margins.l} y={height - 21} fontSize={8.5} fill="#7a838f">{fmt(min, { compact: true })}</text>
        <text x={margins.l + Math.min(220, width - margins.l - 60)} y={height - 21} fontSize={8.5} fill="#7a838f" textAnchor="end">{fmt(max, { compact: true })}</text>
      </svg>
    </ChartWrap>
  );
}

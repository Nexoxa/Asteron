import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

function arc(cx: number, cy: number, r: number, a0: number, a1: number, inner = 0): string {
  const p = (a: number, rr: number) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  const [x0, y0] = p(a0, r);
  const [x1, y1] = p(a1, r);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  if (inner <= 0) return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`;
  const [xi0, yi0] = p(a0, inner);
  const [xi1, yi1] = p(a1, inner);
  return `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${xi1},${yi1} A${inner},${inner} 0 ${large} 0 ${xi0},${yi0} Z`;
}

export default function Pie({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const labelName = spec.x;
  const valueName = spec.y;
  const agg = spec.agg ?? 'sum';

  const model = useMemo(() => {
    if (!labelName) return [];
    const p = pivot(rows, labelName, undefined, valueName, agg);
    return p.rowKeys.map((k) => ({ label: k, value: Math.max(0, p.rowTotals[k] ?? 0) }));
  }, [rows, labelName, valueName, agg]);

  if (!labelName || !valueName) return <Hint text="Choose a category (X) and a measure (Y)." />;

  const legend = model.map((m) => ({ label: m.label, color: colorMap(model.map((x) => x.label))[m.label] }));
  const colors = colorMap(model.map((m) => m.label));
  const total = model.reduce((a, b) => a + b.value, 0) || 1;
  const legendW = legend.length ? Math.min(150, Math.max(90, width * 0.36)) : 0;
  const size = Math.max(40, Math.min(width - legendW - 16, height - 30));
  const cx = 12 + size / 2;
  const cy = 12 + size / 2;
  const r = size / 2;
  const donut = spec.type === 'donut';
  const inner = r * (donut ? 0.64 : 0.52);

  let angle = -Math.PI / 2;

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        {model.map((m) => {
          const share = m.value / total;
          const a0 = angle;
          const a1 = angle + share * Math.PI * 2;
          angle = a1;
          const ids = rows.filter((r) => String(r[labelName]) === m.label).map((r) => Number(r.__id));
          const isMarked = ids.some((id) => marked.has(id));
          const mid = (a0 + a1) / 2;
          const labelR = r * 0.8;
          return (
            <g key={m.label} style={{ cursor: 'pointer' }} {...markProps(`${m.label}: ${fmt(m.value, { compact: true })} (${(share * 100).toFixed(1)}%)`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${m.label}: ${fmt(m.value, { compact: true })} (${(share * 100).toFixed(1)}%)`}</title>
              <path d={arc(cx, cy, r - 6, a0, a1, inner)} fill={colors[m.label]} opacity={marked.size && !isMarked ? 0.35 : 0.92}
                stroke={isMarked ? '#1c2430' : '#ffffff'} strokeWidth={isMarked ? 2 : 1} />
              {share > 0.045 && (
                <text
                  x={cx + labelR * Math.cos(mid)}
                  y={cy + labelR * Math.sin(mid) + 3}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#20252c"
                  pointerEvents="none"
                  style={{ fontWeight: 600 }}
                >
                  {(share * 100).toFixed(1)}%
                </text>
              )}
            </g>
          );
        })}
        {!model.length && <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={11} fill="#7a838f">No rows match the filters</text>}
        {donut && !!model.length && (
          <g pointerEvents="none">
            <text x={cx} y={cy - 2} textAnchor="middle" fontSize={Math.max(15, size * 0.09)} fontWeight={600} fill="#20252c">
              {fmt(total, { compact: true })}
            </text>
            <text x={cx} y={cy + 14} textAnchor="middle" fontSize={10} fill="#7a838f">
              total
            </text>
          </g>
        )}
        <text x={width - 12} y={height - 8} textAnchor="end" fontSize={10} fill="#7a838f">
          {fmt(total, { compact: true })} total
        </text>
      </svg>
    </ChartWrap>
  );
}

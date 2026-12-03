import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt } from '../lib/scale';
import { colorMap, shade } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

export default function Pie3D({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const labelName = spec.x;
  const valueName = spec.y;
  const agg = spec.agg ?? 'sum';

  const slices = useMemo(() => {
    if (!labelName || !valueName) return [];
    const p = pivot(rows, labelName, undefined, valueName, agg);
    return p.rowKeys
      .map((k) => ({ label: k, value: Math.max(0, p.rowTotals[k] ?? 0) }))
      .filter((s) => s.value > 0);
  }, [rows, labelName, valueName, agg]);

  if (!labelName || !valueName) return <Hint text="Choose a category (X) and a measure (Y)." />;

  const total = slices.reduce((a, b) => a + b.value, 0) || 1;
  const colors = colorMap(slices.map((s) => s.label));
  const margins = { l: 14, r: 132, t: 12, b: 22 };
  const rx = Math.max(24, Math.min((width - margins.l - margins.r - 24) / 2, (height - margins.t - margins.b) / 1.35));
  const ry = rx * 0.5;
  const depth = Math.max(8, rx * 0.16);
  const cx = margins.l + 12 + rx;
  const cy = margins.t + (height - margins.t - margins.b) / 2 - depth * 0.4;

  const P = (a: number, r = 1): [number, number] => [cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)];
  const largeArc = (a0: number, a1: number) => (a1 - a0 > Math.PI ? 1 : 0);
  const topPath = (a0: number, a1: number) => {
    const [x0, y0] = P(a0);
    const [x1, y1] = P(a1);
    return `M${cx},${cy} L${x0},${y0} A${rx},${ry} 0 ${largeArc(a0, a1)} 1 ${x1},${y1} Z`;
  };
  const wallPath = (a0: number, a1: number) => {
    const [x0, y0] = P(a0);
    const [x1, y1] = P(a1);
    return `M${x0},${y0} A${rx},${ry} 0 ${largeArc(a0, a1)} 1 ${x1},${y1} L${x1},${y1 + depth} A${rx},${ry} 0 ${largeArc(a0, a1)} 0 ${x0},${y0 + depth} Z`;
  };

  let angle = -Math.PI / 2;
  const segments = slices.map((s) => {
    const a0 = angle;
    const share = s.value / total;
    angle += share * Math.PI * 2;
    const ids = rows.filter((r) => String(r[labelName]) === s.label).map((r) => Number(r.__id));
    return { ...s, a0, a1: angle, mid: a0 + (angle - a0) / 2, share, ids };
  });

  const legend = segments.map((s) => ({ label: s.label, color: colors[s.label] }));
  const walls = segments.filter((s) => s.share < 0.999 && Math.sin(s.mid) > -0.05).sort((a, b) => Math.sin(a.mid) - Math.sin(b.mid));

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        {walls.map((s) => (
          <path key={`w-${s.label}`} d={wallPath(s.a0, s.a1)} fill={shade(colors[s.label], 0.68)} />
        ))}
        {segments.map((s) => {
          const isMarked = s.ids.some((id) => marked.has(id));
          const [lx, ly] = P(s.mid, 0.62);
          return (
            <g key={s.label} style={{ cursor: 'pointer' }} {...markProps(`${s.label}: ${fmt(s.value, { compact: true })} (${(s.share * 100).toFixed(1)}%)`, (additive) => onMark(s.ids, additive))} onClick={(event) => onMark(s.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${s.label}: ${fmt(s.value, { compact: true })} (${(s.share * 100).toFixed(1)}%)`}</title>
              {s.share >= 0.999 ? (
                <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={colors[s.label]} fillOpacity={marked.size && !isMarked ? 0.35 : 0.93} stroke={isMarked ? '#1c2430' : '#fff'} strokeWidth={isMarked ? 2 : 1} />
              ) : (
                <path d={topPath(s.a0, s.a1)} fill={colors[s.label]} fillOpacity={marked.size && !isMarked ? 0.35 : 0.93} stroke={isMarked ? '#1c2430' : '#fff'} strokeWidth={isMarked ? 2 : 1} />
              )}
              {s.share > 0.05 && (
                <text x={lx} y={ly + 3} textAnchor="middle" fontSize={10} fill="#20252c" style={{ fontWeight: 600 }} pointerEvents="none">
                  {(s.share * 100).toFixed(1)}%
                </text>
              )}
            </g>
          );
        })}
        <text x={margins.l + 4} y={height - 5} fontSize={9} fill="#8a939d">{fmt(total, { compact: true })} total</text>
        {!segments.length && <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={11} fill="#7a838f">No rows match the filters</text>}
      </svg>
    </ChartWrap>
  );
}

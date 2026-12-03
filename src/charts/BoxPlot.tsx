import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { fmt, linTicks, niceMax, quantile } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

export default function BoxPlot({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const groupName = spec.x;
  const valueName = spec.y;

  const groups = useMemo(() => {
    if (!groupName || !valueName) return [];
    const map = new Map<string, { values: number[]; ids: number[] }>();
    for (const r of rows) {
      const v = Number(r[valueName]);
      if (!Number.isFinite(v)) continue;
      const k = String(r[groupName] ?? '(empty)');
      if (!map.has(k)) map.set(k, { values: [], ids: [] });
      map.get(k)!.values.push(v);
      map.get(k)!.ids.push(Number(r.__id));
    }
    return Array.from(map.entries())
      .map(([label, d]) => {
        const sorted = [...d.values].sort((a, b) => a - b);
        return {
          label,
          ids: d.ids,
          q1: quantile(sorted, 0.25),
          med: quantile(sorted, 0.5),
          q3: quantile(sorted, 0.75),
          lo: sorted[0],
          hi: sorted[sorted.length - 1],
          outliers: sorted.filter((v) => v < quantile(sorted, 0.25) - 1.5 * (quantile(sorted, 0.75) - quantile(sorted, 0.25)) || v > quantile(sorted, 0.75) + 1.5 * (quantile(sorted, 0.75) - quantile(sorted, 0.25))),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }, [rows, groupName, valueName]);

  if (!groupName || !valueName) return <Hint text="Choose a group (X) and a numeric measure (Y)." />;

  const colors = colorMap(groups.map((g) => g.label));
  const margins = { l: 60, r: 18, t: 14, b: 54 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const maxV = niceMax(Math.max(1, ...groups.map((g) => g.hi)));
  const minV = Math.min(0, ...groups.map((g) => g.lo));
  const Y = (v: number) => margins.t + ph - ((v - minV) / (maxV - minV || 1)) * ph;
  const band = pw / Math.max(1, groups.length);
  const bw = Math.min(58, band * 0.5);
  const ticks = linTicks(minV, maxV, 5);
  const legend = groups.length <= 12 ? groups.map((g) => ({ label: g.label, color: colors[g.label] })) : [];

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">{fmt(t, { compact: true })}</text>
          </g>
        ))}
        {groups.map((g, i) => {
          const cx = margins.l + band * i + band / 2;
          const isMarked = g.ids.some((id) => marked.has(id));
          const color = colors[g.label];
          return (
            <g key={g.label} style={{ cursor: 'pointer' }} {...markProps(`${g.label}: median ${fmt(g.med)}, Q1 ${fmt(g.q1)}, Q3 ${fmt(g.q3)}`, (additive) => onMark(g.ids, additive))} onClick={(event) => onMark(g.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${g.label}\nmedian ${fmt(g.med)}\nQ1 ${fmt(g.q1)} · Q3 ${fmt(g.q3)}\nrange ${fmt(g.lo)}–${fmt(g.hi)}`}</title>
              <line x1={cx} x2={cx} y1={Y(g.hi)} y2={Y(g.lo)} stroke={isMarked ? '#1c2430' : color} strokeWidth={isMarked ? 2 : 1.2} />
              <line x1={cx - bw / 3} x2={cx + bw / 3} y1={Y(g.hi)} y2={Y(g.hi)} stroke="#5a626d" />
              <line x1={cx - bw / 3} x2={cx + bw / 3} y1={Y(g.lo)} y2={Y(g.lo)} stroke="#5a626d" />
              <rect x={cx - bw / 2} y={Y(g.q3)} width={bw} height={Math.max(1, Y(g.q1) - Y(g.q3))} fill={color} fillOpacity={0.5} stroke={color} strokeWidth={1.2} />
              <line x1={cx - bw / 2} x2={cx + bw / 2} y1={Y(g.med)} y2={Y(g.med)} stroke="#1c2430" strokeWidth={2} />
              {g.outliers.slice(0, 40).map((o, oi) => (
                <circle key={oi} cx={cx + ((oi % 5) - 2) * 3} cy={Y(o)} r={2} fill={color} fillOpacity={0.65} />
              ))}
              <text x={cx} y={margins.t + ph + 14} textAnchor="end" fontSize={9.5} fill="#46505b"
                transform={`rotate(-30, ${cx}, ${margins.t + ph + 14})`}>
                {g.label.length > 14 ? g.label.slice(0, 13) + '…' : g.label}
              </text>
            </g>
          );
        })}
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">{valueName}</text>
      </svg>
    </ChartWrap>
  );
}

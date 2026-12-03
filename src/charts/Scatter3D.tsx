import { useMemo, useRef, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { extent } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

type Pt = { id: number; v: [number, number, number]; c: string };

export default function Scatter3D({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const zName = spec.sizeBy;
  const colorName = spec.colorBy;
  const [rot, setRot] = useState({ yaw: -0.6, pitch: 0.34 });
  const dragRef = useRef<{ sx: number; sy: number; yaw: number; pitch: number } | null>(null);

  const data = useMemo<Pt[]>(() => {
    if (!xName || !yName || !zName) return [];
    return rows
      .map((r) => ({
        id: Number(r.__id),
        v: [Number(r[xName]), Number(r[yName]), Number(r[zName])] as [number, number, number],
        c: colorName ? String(r[colorName]) : '',
      }))
      .filter((d) => d.v.every((n) => Number.isFinite(n)));
  }, [rows, xName, yName, zName, colorName]);

  const bounds = useMemo(() => [0, 1, 2].map((i) => extent(data.map((d) => d.v[i]))) as [number, number][], [data]);
  const colors = useMemo(() => colorMap(Array.from(new Set(data.map((d) => d.c)))), [data]);

  if (!xName || !yName || !zName) return <Hint text="3D scatter needs X, Y and a Z measure (Size by)." />;

  const legend = colorName ? Object.keys(colors).sort().map((label) => ({ label, color: colors[label] })) : [];
  const margins = { l: 16, r: legend.length ? 118 : 16, t: 12, b: 28 };
  const pw = Math.max(20, width - margins.l - margins.r);
  const ph = Math.max(20, height - margins.t - margins.b);
  const cx = margins.l + pw / 2;
  const cy = margins.t + ph / 2;
  const radius3d = Math.min(pw, ph) * 0.38;
  const { yaw, pitch } = rot;

  const norm = (i: number, v: number) => {
    const [lo, hi] = bounds[i];
    return ((v - lo) / (hi - lo || 1)) * 2 - 1;
  };

  const proj = (p: number[]) => {
    const nx = p[0];
    const ny = p[1];
    const nz = p[2];
    const x1 = nx * Math.cos(yaw) + nz * Math.sin(yaw);
    const z1 = -nx * Math.sin(yaw) + nz * Math.cos(yaw);
    const y2 = ny * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = ny * Math.sin(pitch) + z1 * Math.cos(pitch);
    return { x: cx + x1 * radius3d, y: cy - y2 * radius3d, depth: z2 };
  };

  const boxCorners = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ].map(proj);
  const boxEdges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];

  const sorted = data
    .map((d) => ({ d, p: proj([norm(0, d.v[0]), norm(1, d.v[1]), norm(2, d.v[2])]) }))
    .sort((a, b) => a.p.depth - b.p.depth);

  const clampX = (x: number) => Math.max(margins.l + 8, Math.min(width - margins.r - 8, x));
  const clampY = (y: number) => Math.max(margins.t + 10, Math.min(height - 26, y));
  const axisLabels: { pos: { x: number; y: number }; text: string; anchor: 'start' | 'middle' | 'end' }[] = [
    { pos: { x: clampX(proj([1.12, -1.05, 1]).x), y: clampY(proj([1.12, -1.05, 1]).y) }, text: xName, anchor: 'start' },
    { pos: { x: clampX(proj([-1, 1.14, 1]).x), y: clampY(proj([-1, 1.14, 1]).y) }, text: yName, anchor: 'middle' },
    { pos: { x: clampX(proj([-1.02, -1.05, 1.12]).x), y: clampY(proj([-1.02, -1.05, 1.12]).y) }, text: zName, anchor: 'end' },
  ];

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg
        width={width}
        height={height}
        className="chart-svg"
        style={{ cursor: 'grab', touchAction: 'none' }}
        onMouseDown={(e) => {
          dragRef.current = { sx: e.clientX, sy: e.clientY, yaw: rot.yaw, pitch: rot.pitch };
        }}
        onMouseMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          setRot({
            yaw: d.yaw + (e.clientX - d.sx) * 0.008,
            pitch: Math.max(-1.35, Math.min(1.35, d.pitch + (e.clientY - d.sy) * 0.008)),
          });
        }}
        onMouseUp={() => {
          dragRef.current = null;
        }}
        onMouseLeave={() => {
          dragRef.current = null;
        }}
        onDoubleClick={() => setRot({ yaw: -0.6, pitch: 0.34 })}
      >
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfdfd" stroke="#e4e9ee" />
        {boxEdges.map(([a, b], i) => (
          <line key={i} x1={boxCorners[a].x} y1={boxCorners[a].y} x2={boxCorners[b].x} y2={boxCorners[b].y} stroke="#d2dade" strokeWidth={1} />
        ))}
        {axisLabels.map((l) => (
          <text key={l.text} x={l.pos.x} y={l.pos.y + 3} textAnchor={l.anchor} fontSize={9.5} fill="#5a626d">
            {l.text}
          </text>
        ))}

        {sorted.map(({ d, p }) => {
          const isMarked = marked.has(d.id);
          return (
            <circle
              key={d.id}
              cx={p.x}
              cy={p.y}
              r={isMarked ? 5.2 : 3.6}
              fill={colorName ? colors[d.c] : '#2ba3ae'}
              fillOpacity={marked.size && !isMarked ? 0.22 : 0.72}
              stroke={isMarked ? '#1c2430' : '#ffffff'}
              strokeWidth={isMarked ? 1.6 : 0.7}
              style={{ cursor: 'pointer' }}
              {...markProps(`${xName} ${d.v[0]}, ${yName} ${d.v[1]}, ${zName} ${d.v[2]}`, (additive) => onMark([d.id], additive))}
              onClick={(e) => {
                e.stopPropagation();
                onMark([d.id], e.shiftKey || e.ctrlKey || e.metaKey);
              }}
            >
              <title>{`${xName}: ${d.v[0]}\n${yName}: ${d.v[1]}\n${zName}: ${d.v[2]}${colorName ? `\n${colorName}: ${d.c}` : ''}`}</title>
            </circle>
          );
        })}
        <text x={margins.l + 4} y={height - 6} fontSize={8.5} fill="#8a939d">
          {`X ${xName} · Y ${yName} · Z ${zName}`}
        </text>
        <text x={margins.l + pw - 4} y={height - 6} textAnchor="end" fontSize={8.5} fill="#8a939d">
          drag to rotate · double-click reset
        </text>
        {!data.length && (
          <text x={cx} y={cy} textAnchor="middle" fontSize={11} fill="#7a838f">
            No rows with three numeric values
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

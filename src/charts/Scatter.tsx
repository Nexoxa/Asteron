import { useMemo, useRef, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { extent, fmt, linTicks, logTicks } from '../lib/scale';
import { fitOnAxes } from '../lib/fit';
import { colorMap, continuousRamp, CONTINUOUS_COLORS } from '../lib/colors';
import { ChartWrap, GradientLegend, Hint, Legend, markProps } from './primitives';
import ReferenceMarks from './ReferenceMarks';

type Pt = { id: number; x: number; y: number; c: string; cv: number; s: number };

export default function Scatter({ rows, columns, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const colorName = spec.colorBy;
  const colorIsNumeric = !!colorName && columns.find((c) => c.name === colorName)?.type === 'number';
  const sizeName = spec.type === 'bubble' ? spec.sizeBy : undefined;
  const [brush, setBrush] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const brushRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const data = useMemo<Pt[]>(() => {
    if (!xName || !yName) return [];
    return rows
      .map((r) => ({
        id: Number(r.__id),
        x: Number(r[xName]),
        y: Number(r[yName]),
        c: colorName ? String(r[colorName]) : '',
        cv: colorName ? Number(r[colorName]) : NaN,
        s: sizeName ? Number(r[sizeName]) : 0,
      }))
      .filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y));
  }, [rows, xName, yName, colorName, sizeName]);

  const colors = useMemo(() => colorMap(Array.from(new Set(data.map((d) => d.c)))), [data]);
  const colorValues = data.map((d) => d.cv).filter((v) => Number.isFinite(v));
  const colorMin = colorValues.length ? Math.min(...colorValues) : 0;
  const colorMax = colorValues.length ? Math.max(...colorValues) : 1;
  const colorFor = (d: Pt) => (colorIsNumeric ? continuousRamp((d.cv - colorMin) / (colorMax - colorMin || 1)) : d.c ? colors[d.c] : '#2ba3ae');
  const legend = spec.colorBy && !colorIsNumeric ? Object.entries(colors).map(([label, color]) => ({ label, color })) : [];
  const margins = { l: 58, r: colorName ? 128 : 20, t: 14, b: 38 };

  if (!xName || !yName) return <Hint text="Pick an X column and a Y column to plot." />;

  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const useLogX = !!spec.logX;
  const useLogY = !!spec.logY;
  const valid = data.filter((d) => (!useLogX || d.x > 0) && (!useLogY || d.y > 0));
  const [x0r, x1r] = extent(valid.map((d) => (useLogX ? Math.log10(d.x) : d.x)));
  const [y0r, y1r] = extent(valid.map((d) => (useLogY ? Math.log10(d.y) : d.y)));
  const padX = (x1r - x0r) * 0.04;
  const padY = (y1r - y0r) * 0.06;
  const x0 = x0r - padX;
  const x1 = x1r + padX;
  const y0 = y0r - padY;
  const y1 = y1r + padY;
  const px = (t: number) => margins.l + ((t - x0) / (x1 - x0 || 1)) * pw;
  const py = (t: number) => margins.t + ph - ((t - y0) / (y1 - y0 || 1)) * ph;
  const X = (v: number) => px(useLogX ? Math.log10(v) : v);
  const Y = (v: number) => py(useLogY ? Math.log10(v) : v);

  const xTicks = useLogX ? logTicks(Math.pow(10, x0), Math.pow(10, x1)) : linTicks(x0, x1, 6);
  const yTicks = useLogY ? logTicks(Math.pow(10, y0), Math.pow(10, y1)) : linTicks(y0, y1, 5);

  const sizeExtent = extent(valid.map((d) => d.s).filter((v) => Number.isFinite(v) && v > 0));
  const radius = (d: Pt) => {
    if (!sizeName) return 3.2;
    const t = (d.s - sizeExtent[0]) / (sizeExtent[1] - sizeExtent[0] || 1);
    return 3 + Math.sqrt(Math.max(0, Math.min(1, t))) * 11;
  };

  const additive = (e: React.MouseEvent) => e.shiftKey || e.ctrlKey || e.metaKey;

  return (
    <ChartWrap
      legend={
        colorIsNumeric ? (
          <GradientLegend label={colorName!} min={colorMin} max={colorMax} colors={CONTINUOUS_COLORS} />
        ) : (
          <Legend items={legend} />
        )
      }
    >
      <svg
        width={width}
        height={height}
        className="chart-svg"
        onMouseDown={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          startRef.current = { x: e.clientX - r.left, y: e.clientY - r.top };
          const rect = { x0: startRef.current.x, y0: startRef.current.y, x1: startRef.current.x, y1: startRef.current.y };
          brushRef.current = rect;
          setBrush(rect);
        }}
        onMouseMove={(e) => {
          if (!startRef.current) return;
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const rect = { x0: startRef.current.x, y0: startRef.current.y, x1: e.clientX - r.left, y1: e.clientY - r.top };
          brushRef.current = rect;
          setBrush(rect);
        }}
        onMouseUp={(e) => {
          const start = startRef.current;
          startRef.current = null;
          const b = brushRef.current;
          brushRef.current = null;
          setBrush(null);
          if (!start || !b) return;
          const bx0 = Math.min(start.x, b.x1);
          const bx1 = Math.max(start.x, b.x1);
          const by0 = Math.min(start.y, b.y1);
          const by1 = Math.max(start.y, b.y1);
          if (bx1 - bx0 < 5 && by1 - by0 < 5) return;
          const ids = valid.filter((d) => X(d.x) >= bx0 && X(d.x) <= bx1 && Y(d.y) >= by0 && Y(d.y) <= by1).map((d) => d.id);
          onMark(ids, additive(e));
        }}
      >
        <defs>
          <clipPath id={`fit-${spec.id}`}>
            <rect x={margins.l} y={margins.t} width={pw} height={ph} />
          </clipPath>
        </defs>
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {xTicks.map((t) => (
          <line key={`gx${t}`} x1={X(t)} x2={X(t)} y1={margins.t} y2={margins.t + ph} stroke="#eceef2" />
        ))}
        {yTicks.map((t) => (
          <line key={`gy${t}`} x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke="#eceef2" />
        ))}
        <ReferenceMarks
          lines={spec.refLines}
          bands={spec.refBands}
          markers={spec.refMarkers}
          x={X}
          y={Y}
          plot={{ l: margins.l, t: margins.t, w: pw, h: ph }}
          xDomain={[x0, x1]}
          yDomain={[y0, y1]}
          xLog={useLogX}
          yLog={useLogY}
          xName={xName}
          yName={yName}
        />
        {xTicks.map((t) => (
          <text key={`tx${t}`} x={X(t)} y={margins.t + ph + 14} textAnchor="middle" fontSize={10} fill="#5a626d">
            {fmt(t, { compact: true })}
          </text>
        ))}
        {yTicks.map((t) => (
          <text key={`ty${t}`} x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">
            {fmt(t, { compact: true })}
          </text>
        ))}
        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {xName}
        </text>
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {yName}
        </text>

        {valid.map((d) => {
          const isMarked = marked.has(d.id);
          return (
            <circle
              key={d.id}
              cx={X(d.x)}
              cy={Y(d.y)}
              r={isMarked ? radius(d) + 1.6 : radius(d)}
              fill={colorFor(d)}
              fillOpacity={marked.size && !isMarked ? 0.28 : 0.78}
              stroke={isMarked ? '#1c2430' : 'rgba(255,255,255,0.55)'}
              strokeWidth={isMarked ? 1.6 : 0.6}
              style={{ cursor: 'pointer' }}
              {...markProps(`${xName} ${d.x}, ${yName} ${d.y}`, (additive) => onMark([d.id], additive))}
              onClick={(e) => {
                e.stopPropagation();
                onMark([d.id], additive(e));
              }}
            >
              <title>{`${xName}: ${d.x}\n${yName}: ${d.y}${colorName ? `\n${colorName}: ${colorIsNumeric ? fmt(d.cv) : d.c}` : ''}`}</title>
            </circle>
          );
        })}

        {spec.trend && (() => {
          const fit = fitOnAxes(valid.map((d) => ({ x: d.x, y: d.y })), spec.fit ?? 'linear', { logX: useLogX, logY: useLogY });
          if (!fit) return null;
          const tx = valid.map((d) => (useLogX ? Math.log10(d.x) : d.x));
          const tx0 = Math.min(...tx);
          const tx1 = Math.max(...tx);
          const samples = Array.from({ length: 60 }, (_, i) => tx0 + ((tx1 - tx0) * i) / 59);
          const d = samples
            .map((t, i) => `${i === 0 ? 'M' : 'L'}${px(t).toFixed(1)},${py(fit.predict(t)).toFixed(1)}`)
            .join(' ');
          const kindLabel = fit.kind === 'quadratic' ? 'Quadratic' : fit.kind === 'exponential' ? 'Exponential' : 'Linear';
          return (
            <g pointerEvents="none">
              <path d={d} fill="none" stroke="#1c2430" strokeWidth={1.6} strokeDasharray="6 3" opacity={0.7} clipPath={`url(#fit-${spec.id})`} />
              <text x={margins.l + pw - 6} y={margins.t + 12} textAnchor="end" fontSize={9.5} fontWeight={600} fill="#1c2430" stroke="#ffffff" strokeWidth={3} paintOrder="stroke">
                {`${kindLabel} fit · R² ${fit.r2.toFixed(2)} · n ${fit.n.toLocaleString()}`}
              </text>
            </g>
          );
        })()}

        {brush && (
          <rect
            x={Math.min(brush.x0, brush.x1)}
            y={Math.min(brush.y0, brush.y1)}
            width={Math.abs(brush.x1 - brush.x0)}
            height={Math.abs(brush.y1 - brush.y0)}
            fill="rgba(43,163,174,0.14)"
            stroke="#2ba3ae"
            strokeDasharray="3 2"
            pointerEvents="none"
          />
        )}
        {valid.length === 0 && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2} textAnchor="middle" fontSize={11} fill="#7a838f">
            No rows match the current filters
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

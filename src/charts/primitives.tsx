import type { ReactNode } from 'react';
import { fmt } from '../lib/scale';

export function GradientLegend({ label, min, max, colors }: { label: string; min: number; max: number; colors: string[] }) {
  return (
    <div className="legend gradient-legend" aria-label={`${label} color scale`}>
      <div className="gradient-title">{label}</div>
      <div className="gradient-body">
        <div className="gradient-bar" style={{ background: `linear-gradient(to top, ${colors.join(', ')})` }} />
        <div className="gradient-ticks">
          <span>{fmt(max, { compact: true })}</span>
          <span>{fmt((max + min) / 2, { compact: true })}</span>
          <span>{fmt(min, { compact: true })}</span>
        </div>
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  if (!items.length) return null;
  return (
    <div className="legend" aria-label="Legend">
      {items.map((it) => (
        <div key={it.label} className="legend-row">
          <span className="swatch" style={{ background: it.color }} />
          <span className="legend-label">{it.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Hint({ text }: { text: string }) {
  return <div className="chart-hint">{text}</div>;
}

export function ChartWrap({ children, legend }: { children: ReactNode; legend?: ReactNode }) {
  return (
    <div className="chart-wrap">
      {children}
      {legend}
    </div>
  );
}

export function AxisTitle({ x, y, width, height, xLabel, yLabel }: { x: number; y: number; width: number; height: number; xLabel?: string; yLabel?: string }) {
  return (
    <g className="axis-titles">
      {xLabel && (
        <text x={x + width / 2} y={y + height + 26} textAnchor="middle" fontSize={10.5} fill="#5a626d">
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text transform={`translate(${x - 40},${y + height / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#5a626d">
          {yLabel}
        </text>
      )}
    </g>
  );
}

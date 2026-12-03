import type { KeyboardEvent, ReactNode } from 'react';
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

/**
 * Keyboard activation for a mark that already handles clicks: Enter and Space
 * mark it, and Shift/Ctrl/Meta stay additive. One helper keeps every visual's
 * keyboard behaviour identical to its pointer behaviour.
 */
export function markProps(label: string, activate: (additive: boolean) => void, role: 'button' | 'row' = 'button') {
  return {
    tabIndex: 0,
    role,
    'aria-label': label,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      activate(event.shiftKey || event.ctrlKey || event.metaKey);
    },
  };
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

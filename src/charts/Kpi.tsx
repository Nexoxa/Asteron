import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { aggValue } from '../lib/agg';
import { fmt } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

const isMoney = (name?: string) => !!name && /(sales|profit|revenue|value|cost|price|amount|assets|income)/i.test(name);

export default function Kpi({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const measure = spec.y;
  const agg = spec.agg ?? 'sum';
  const value = useMemo(() => aggValue(rows, measure, agg), [rows, measure, agg]);
  const colorName = spec.colorBy;

  const breakdown = useMemo(() => {
    if (!colorName) return [];
    const map = new Map<string, number>();
    const keys = Array.from(new Set(rows.map((r) => String(r[colorName]))));
    for (const k of keys) map.set(k, aggValue(rows.filter((r) => String(r[colorName]) === k), measure, agg));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [rows, colorName, measure, agg]);

  if (!measure) return <Hint text="Choose a measure (Y) for the KPI." />;

  const colors = colorMap(breakdown.map((b) => b[0]));
  const total = breakdown.reduce((a, b) => a + Math.abs(b[1]), 0) || 1;
  const label = `${agg.toUpperCase()}(${measure})`;

  return (
    <ChartWrap legend={colorName ? <Legend items={breakdown.map((b) => ({ label: b[0], color: colors[b[0]] }))} /> : undefined}>
      <div className="kpi" style={{ width, height }}>
        <div className="kpi-label" title={label}>{label}</div>
        <div className="kpi-value" style={{ fontSize: Math.max(20, Math.min(34, width / 8)) }}>
          {fmt(value, { compact: Math.abs(value) >= 100000, money: isMoney(measure) })}
        </div>
        <div className="kpi-sub">
          {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'} in scope
        </div>
        {!!breakdown.length && (
          <div className="kpi-break">
            {breakdown.map(([k, v]) => {
              const ids = rows.filter((r) => String(r[colorName!]) === k).map((r) => Number(r.__id));
              const isMarked = ids.some((id) => marked.has(id));
              return (
                <div key={k} className="kpi-bar-row" {...markProps(`${k}: ${fmt(v, { money: isMoney(measure) })}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)} title={`${k}: ${fmt(v, { money: isMoney(measure) })}`}>
                  <span className="kpi-bar-label">{k}</span>
                  <span className="kpi-bar-track">
                    <span className="kpi-bar-fill" style={{ width: `${(Math.abs(v) / total) * 100}%`, background: colors[k], opacity: isMarked ? 1 : 0.8 }} />
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ChartWrap>
  );
}

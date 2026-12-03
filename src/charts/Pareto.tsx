import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { aggValue, formatKey } from '../lib/agg';
import { fmt, linTicks, niceMax } from '../lib/scale';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

export default function Pareto({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const valueName = spec.y;
  const agg = spec.agg ?? 'sum';

  const model = useMemo(() => {
    if (!xName) return null;
    const groups = new Map<string, { rows: typeof rows; value: number }>();
    for (const row of rows) {
      const key = formatKey(row[xName]);
      if (!groups.has(key)) groups.set(key, { rows: [], value: 0 });
      groups.get(key)!.rows.push(row);
    }
    const items = Array.from(groups.entries())
      .map(([label, group]) => ({
        label,
        value: aggValue(group.rows, valueName, agg),
        ids: group.rows.map((row) => Number(row.__id)),
      }))
      .filter((item) => Number.isFinite(item.value) && item.value >= 0)
      .sort((a, b) => b.value - a.value);

    const shown = items.slice(0, 24);
    const omitted = items.slice(24);
    const total = shown.reduce((sum, item) => sum + item.value, 0);
    let running = 0;
    const points = shown.map((item) => {
      running += item.value;
      return { ...item, share: total > 0 ? (running / total) * 100 : 0 };
    });
    return { items: points, total, omitted: omitted.length };
  }, [rows, xName, valueName, agg]);

  if (!xName || !valueName) return <Hint text="Choose a category (X) and a measure (Y)." />;
  if (!model || !model.items.length) return <Hint text="No non-negative values to rank." />;

  const margins = { l: 58, r: 62, t: 18, b: 64 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const maxValue = niceMax(Math.max(1, ...model.items.map((item) => item.value)));
  const band = pw / Math.max(1, model.items.length);
  const barWidth = Math.max(2, band * 0.62);
  const Y = (value: number) => margins.t + ph - (value / maxValue) * ph;
  const YP = (percent: number) => margins.t + ph - (percent / 100) * ph;
  const leftTicks = linTicks(0, maxValue, 5);
  const rightTicks = [0, 25, 50, 75, 100];
  const maxChars = Math.max(5, Math.floor(band / 6.4));

  const line = model.items
    .map((item, index) => `${index === 0 ? 'M' : 'L'}${(margins.l + band * index + band / 2).toFixed(1)},${YP(item.share).toFixed(1)}`)
    .join(' ');

  const mark = (ids: number[], additive: boolean) => onMark(ids, additive);

  return (
    <ChartWrap
      legend={
        <Legend
          items={[
            { label: `${agg.toUpperCase()}(${valueName})`, color: '#2ba3ae' },
            { label: 'Cumulative %', color: '#e8388f' },
          ]}
        />
      }
    >
      <svg width={width} height={height} className="chart-svg" role="img" aria-label={`Pareto chart of ${valueName} by ${xName}`}>
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />

        {leftTicks.map((tick) => (
          <g key={`left-${tick}`}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(tick)} y2={Y(tick)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(tick) + 3} textAnchor="end" fontSize={10} fill="#5a626d">
              {fmt(tick, { compact: true })}
            </text>
          </g>
        ))}

        {rightTicks.map((tick) => (
          <text key={`right-${tick}`} x={margins.l + pw + 8} y={YP(tick) + 3} fontSize={10} fill="#8a536e">
            {tick}%
          </text>
        ))}

        {model.items.map((item, index) => {
          const x = margins.l + band * index + (band - barWidth) / 2;
          const y = Y(item.value);
          const isMarked = item.ids.some((id) => marked.has(id));
          return (
            <g key={item.label} style={{ cursor: 'pointer' }} {...markProps(`${item.label}: ${fmt(item.value, { compact: true })} · ${item.share.toFixed(1)}% cumulative`, (additive) => mark(item.ids, additive))} onClick={(event) => mark(item.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${item.label}: ${fmt(item.value, { compact: true })} · ${item.share.toFixed(1)}% cumulative`}</title>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(0, margins.t + ph - y)}
                fill="#2ba3ae"
                opacity={marked.size && !isMarked ? 0.38 : 0.92}
                stroke={isMarked ? '#1c2430' : 'none'}
                strokeWidth={1}
                rx={1.5}
              />
              <text
                x={margins.l + band * index + band / 2}
                y={margins.t + ph + 14}
                textAnchor="end"
                fontSize={9.5}
                fill="#46505b"
                transform={`rotate(-32, ${margins.l + band * index + band / 2}, ${margins.t + ph + 14})`}
              >
                {item.label.length > maxChars ? `${item.label.slice(0, maxChars - 1)}…` : item.label}
              </text>
            </g>
          );
        })}

        <path d={line} fill="none" stroke="#e8388f" strokeWidth={2} pointerEvents="none" />
        {model.items.map((item, index) => (
          <circle
            key={`point-${item.label}`}
            cx={margins.l + band * index + band / 2}
            cy={YP(item.share)}
            r={2.6}
            fill="#ffffff"
            stroke="#e8388f"
            strokeWidth={1.6}
            pointerEvents="none"
          />
        ))}

        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {xName}
        </text>
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {`${agg.toUpperCase()}(${valueName})`}
        </text>
        <text transform={`translate(${width - 8},${margins.t + ph / 2}) rotate(90)`} textAnchor="middle" fontSize={10.5} fill="#8a536e">
          Cumulative contribution
        </text>

        {model.omitted > 0 && (
          <text x={margins.l + pw} y={margins.t - 6} textAnchor="end" fontSize={9.5} fill="#7a838f">
            +{model.omitted} smaller categor{model.omitted === 1 ? 'y' : 'ies'} omitted
          </text>
        )}
        {!rows.length && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2} textAnchor="middle" fontSize={11} fill="#7a838f">
            No rows match the current filters
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

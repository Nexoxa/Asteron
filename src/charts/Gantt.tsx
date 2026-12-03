import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { ganttModel } from '../lib/gantt';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function tickLabel(ms: number, span: number): string {
  const date = new Date(ms);
  if (span > 500 * DAY) return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export default function Gantt({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const model = useMemo(
    () => ganttModel(rows, spec),
    [rows, spec.x, spec.start, spec.end, spec.colorBy]
  );

  if (!spec.x || !spec.start || !spec.end) {
    return <Hint text="Choose a task label plus start and end date columns." />;
  }
  if (!model.tasks.length) {
    return <Hint text="No rows have a valid start and end date." />;
  }

  const margins = {
    l: Math.min(184, Math.max(104, width * 0.22)),
    r: 18,
    t: 22,
    b: 38,
  };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const capacity = Math.max(6, Math.floor(ph / 13));
  const tasks = model.tasks.slice(0, capacity);
  const rowH = ph / Math.max(1, tasks.length);
  const barH = Math.max(4, Math.min(18, rowH * 0.56));
  const span = Math.max(DAY, model.max - model.min);
  const X = (ms: number) => margins.l + ((ms - model.min) / span) * pw;

  const colorKeys = Array.from(
    new Set(tasks.map((task) => task.colorKey).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const colors = colorMap(colorKeys);
  const legend = spec.colorBy ? colorKeys.map((key) => ({ label: key, color: colors[key] })) : [];
  const ticks = Array.from({ length: 5 }, (_, index) => model.min + (span * index) / 4);
  const today = Date.now();
  const showToday = today >= model.min && today <= model.max;
  const labelChars = Math.max(8, Math.floor((margins.l - 16) / 5.8));
  const omitted = model.total - tasks.length;

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg
        width={width}
        height={height}
        className="chart-svg"
        role="img"
        aria-label={`Gantt chart of ${spec.x} from ${spec.start} to ${spec.end}`}
      >
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />

        {ticks.map((tick) => {
          const x = X(tick);
          return (
            <g key={`tick-${tick}`}>
              <line x1={x} x2={x} y1={margins.t} y2={margins.t + ph} stroke="#eef1f4" />
              <text x={x} y={margins.t + ph + 14} textAnchor="middle" fontSize={9.5} fill="#5a626d">
                {tickLabel(tick, span)}
              </text>
            </g>
          );
        })}

        {showToday && (
          <g pointerEvents="none">
            <line
              x1={X(today)}
              x2={X(today)}
              y1={margins.t}
              y2={margins.t + ph}
              stroke="#b03a2e"
              strokeDasharray="3 3"
              strokeOpacity={0.65}
            />
            <text x={X(today) + 3} y={margins.t + 8} fontSize={8.5} fill="#b03a2e">
              today
            </text>
          </g>
        )}

        {tasks.map((task, index) => {
          const y = margins.t + index * rowH + (rowH - barH) / 2;
          const x = X(task.start);
          const barWidth = Math.max(2, X(task.end) - x);
          const color = spec.colorBy ? colors[task.colorKey] ?? '#2ba3ae' : '#2ba3ae';
          const isMarked = marked.has(task.id);
          const dimmed = marked.size > 0 && !isMarked;
          const label = task.label.length > labelChars ? `${task.label.slice(0, labelChars - 1)}…` : task.label;
          const days = Math.max(1, Math.round((task.end - task.start) / DAY));
          return (
            <g
              key={`${task.id}-${task.start}`}
              style={{ cursor: 'pointer' }}
              opacity={dimmed ? 0.38 : 1}
              {...markProps(`${task.label}: ${new Date(task.start).toISOString().slice(0, 10)} to ${new Date(task.end).toISOString().slice(0, 10)}`, (additive) => onMark([task.id], additive))}
              onClick={(event) => onMark([task.id], event.shiftKey || event.ctrlKey || event.metaKey)}
            >
              <title>{`${task.label}\n${new Date(task.start).toISOString().slice(0, 10)} → ${new Date(task.end).toISOString().slice(0, 10)} · ${days} day${days === 1 ? '' : 's'}`}</title>
              <text
                x={margins.l - 8}
                y={y + barH / 2 + 3}
                textAnchor="end"
                fontSize={9.5}
                fill="#46505b"
              >
                {label}
              </text>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={2}
                fill={color}
                fillOpacity={isMarked ? 1 : 0.84}
                stroke={isMarked ? '#1c2430' : 'none'}
                strokeWidth={1.2}
              />
              {barWidth > 62 && (
                <text x={x + 5} y={y + barH / 2 + 3} fontSize={8.5} fill="#17353a" pointerEvents="none">
                  {days}d
                </text>
              )}
            </g>
          );
        })}

        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {spec.start} → {spec.end}
        </text>
        <text x={4} y={height - 4} fontSize={9} fill="#7a838f">
          {model.total - tasks.length > 0
            ? `${tasks.length} of ${model.total} tasks shown`
            : `${tasks.length} task${tasks.length === 1 ? '' : 's'}`}
          {omitted > 0 ? ` · ${omitted} more` : ''}
          {model.skipped > 0 ? ` · ${model.skipped} skipped` : ''}
        </text>
      </svg>
    </ChartWrap>
  );
}

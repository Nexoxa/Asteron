import { useMemo } from 'react';
import type { ChartProps, Row } from '../lib/types';
import { beeswarmOffsets } from '../lib/beeswarm';
import { colorMap } from '../lib/colors';
import { extent, fmt, linTicks } from '../lib/scale';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

const MAX_POINTS = 4000;
const MAX_CATEGORIES = 16;

type Point = { id: number; y: number; colorKey: string };
type Category = { key: string; points: Point[] };

export default function Beeswarm({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const colorName = spec.colorBy;

  const model = useMemo(() => {
    if (!xName || !yName) return null;
    const groups = new Map<string, Point[]>();
    let accepted = 0;
    let omittedPoints = 0;

    for (const row of rows) {
      const value = Number(row[yName]);
      if (!Number.isFinite(value)) continue;
      if (accepted >= MAX_POINTS) {
        omittedPoints += 1;
        continue;
      }
      const key = String(row[xName] ?? '(empty)');
      const point: Point = {
        id: Number(row.__id),
        y: value,
        colorKey: colorName ? String(row[colorName] ?? '(empty)') : '',
      };
      const bucket = groups.get(key);
      if (bucket) bucket.push(point);
      else groups.set(key, [point]);
      accepted += 1;
    }

    const allKeys = Array.from(groups.keys()).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
    const keys = allKeys.slice(0, MAX_CATEGORIES);
    const categories: Category[] = keys.map((key) => ({ key, points: groups.get(key) ?? [] }));
    const visiblePoints = categories.flatMap((category) => category.points);
    if (!visiblePoints.length) return null;

    const values = visiblePoints.map((point) => point.y);
    const [rawLo, rawHi] = extent(values);
    const padding = (rawHi - rawLo || Math.max(1, Math.abs(rawHi))) * 0.06;
    const lo = rawLo - padding;
    const hi = rawHi + padding;

    return {
      categories,
      lo,
      hi,
      omittedCategories: allKeys.length - keys.length,
      omittedPoints,
      visiblePoints: visiblePoints.length,
      totalPoints: rows.length,
    };
  }, [rows, xName, yName, colorName]);

  if (!xName || !yName) return <Hint text="Choose a category (X) and a numeric measure (Y)." />;
  if (!model) return <Hint text="No numeric values to plot." />;

  const margins = { l: 58, r: 16, t: 14, b: 54 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const band = pw / Math.max(1, model.categories.length);
  const Y = (value: number) => margins.t + ph - ((value - model.lo) / (model.hi - model.lo || 1)) * ph;
  const ticks = linTicks(model.lo, model.hi, 5);
  const colorKeys = Array.from(
    new Set(model.categories.flatMap((category) => category.points.map((point) => point.colorKey)).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const colors = colorMap(colorKeys);
  const legend = colorName ? colorKeys.map((key) => ({ label: key, color: colors[key] })) : [];
  const maxOffset = band * 0.36;
  const spacing = Math.max(2, Math.min(6, band * 0.13));
  const labelChars = Math.max(7, Math.floor(band / 6));

  const laidOut = model.categories.map((category) => {
    const offsets = beeswarmOffsets(
      category.points.map((point) => ({ id: point.id, bin: Math.round(Y(point.y) / 6) }))
    );
    return {
      ...category,
      points: category.points.map((point) => {
        const offset = offsets.get(point.id) ?? 0;
        return {
          ...point,
          x: Math.max(margins.l + 3, Math.min(margins.l + pw - 3, margins.l + band * model.categories.indexOf(category) + band / 2 + Math.max(-maxOffset, Math.min(maxOffset, offset * spacing)))),
        };
      }),
    };
  });

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg
        width={width}
        height={height}
        className="chart-svg"
        role="img"
        aria-label={`Beeswarm distribution of ${yName} by ${xName}`}
      >
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((tick) => (
          <g key={`tick-${tick}`}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(tick)} y2={Y(tick)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(tick) + 3} textAnchor="end" fontSize={10} fill="#5a626d">
              {fmt(tick, { compact: true })}
            </text>
          </g>
        ))}

        {laidOut.map((category) => {
          const center = margins.l + band * laidOut.indexOf(category) + band / 2;
          return (
            <g key={category.key}>
              <line
                x1={center}
                x2={center}
                y1={margins.t}
                y2={margins.t + ph}
                stroke="#eef1f4"
                strokeDasharray={category.points.length ? undefined : '2 3'}
              />
              {category.points.map((point) => {
                const isMarked = marked.has(point.id);
                const dimmed = marked.size > 0 && !isMarked;
                const color = colorName ? colors[point.colorKey] ?? '#2ba3ae' : '#2ba3ae';
                return (
                  <circle
                    key={point.id}
                    cx={point.x}
                    cy={Y(point.y)}
                    r={isMarked ? 4.4 : 3.1}
                    fill={color}
                    fillOpacity={dimmed ? 0.18 : isMarked ? 1 : 0.72}
                    stroke={isMarked ? '#1c2430' : 'none'}
                    strokeWidth={1}
                    style={{ cursor: 'pointer' }}
                    {...markProps(`${category.key}: ${fmt(point.y)}`, (additive) => onMark([point.id], additive))}
                    onClick={(event) => onMark([point.id], event.shiftKey || event.ctrlKey || event.metaKey)}
                  >
                    <title>{`${xName}: ${category.key}\n${yName}: ${fmt(point.y)}`}</title>
                  </circle>
                );
              })}
              <text
                x={center}
                y={margins.t + ph + 14}
                textAnchor="end"
                fontSize={9.5}
                fill="#46505b"
                transform={`rotate(-30, ${center}, ${margins.t + ph + 14})`}
              >
                {category.key.length > labelChars ? `${category.key.slice(0, labelChars - 1)}…` : category.key}
              </text>
            </g>
          );
        })}

        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {xName}
        </text>
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {yName}
        </text>
        {(model.omittedCategories > 0 || model.omittedPoints > 0) && (
          <text x={margins.l + pw} y={margins.t - 4} textAnchor="end" fontSize={9} fill="#7a838f">
            {model.omittedCategories > 0 ? `${model.omittedCategories} categories` : `${model.omittedPoints} points`} omitted
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt, linTicks, niceMax } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';
import ReferenceLines from './ReferenceLines';

export default function LineChart({ rows, columns, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const valueName = spec.y;
  const colorName = spec.colorBy;
  const agg = spec.agg ?? 'sum';
  const xIsDate = columns.find((c) => c.name === xName)?.type === 'date';
  const xIsNumeric = columns.find((c) => c.name === xName)?.type === 'number';

  const model = useMemo(() => {
    if (!xName) return null;
    // Date axes are bucketed to months so daily events do not produce a comb.
    const source = xIsDate ? rows.map((r) => ({ ...r, __xBucket: `${String(r[xName] ?? '').slice(0, 7)}-01` })) : rows;
    const key = xIsDate ? '__xBucket' : xName;
    const p = pivot(source, key, colorName, valueName, agg);
    const order = [...p.rowKeys];
    if (xIsDate) order.sort((a, b) => Date.parse(a) - Date.parse(b));
    else if (xIsNumeric) order.sort((a, b) => Number(a) - Number(b));
    else order.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return { order, series: p.colKeys, cells: p.cells, bucketKey: key };
  }, [rows, xName, colorName, valueName, agg, xIsDate, xIsNumeric]);

  const colors = useMemo(() => colorMap(model?.series ?? []), [model]);

  if (!xName || !valueName) return <Hint text="Choose an X column and a measure (Y)." />;
  if (!model) return <Hint text="Nothing to plot." />;

  const isArea = spec.type === 'area';
  const legend = colorName ? model.series.map((s) => ({ label: s, color: colors[s] })) : [];
  const margins = { l: 58, r: legend.length ? 128 : 22, t: 14, b: 44 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);

  const allValues = model.series.length
    ? Object.values(model.cells).flatMap((c) => Object.values(c))
    : [0];
  const maxVal = niceMax(Math.max(1, ...allValues));
  const band = pw / Math.max(1, model.order.length);
  const X = (i: number) => margins.l + band * i + band / 2;
  const Y = (v: number) => margins.t + ph - (v / maxVal) * ph;
  const ticks = linTicks(0, maxVal, 5);

  const xLabelEvery = Math.max(1, Math.ceil(model.order.length / Math.max(4, pw / 70)));
  const keyOf = (r: Record<string, any>) => (xIsDate ? `${String(r[xName] ?? '').slice(0, 7)}-01` : String(r[xName] ?? ''));

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">
              {fmt(t, { compact: true })}
            </text>
          </g>
        ))}
        {model.order.map((key, i) => {
          const markedHere = rows.some((r) => keyOf(r) === key && marked.has(Number(r.__id)));
          return (
            <g key={key}>
              {markedHere && <rect x={margins.l + band * i} y={margins.t} width={band} height={ph} fill="rgba(43,163,174,0.10)" />}
              {i % xLabelEvery === 0 && (
                <text x={X(i)} y={margins.t + ph + 14} textAnchor="middle" fontSize={9.5} fill="#5a626d">
                  {xIsDate ? key.slice(0, 7) : key.length > 10 ? key.slice(0, 9) + '…' : key}
                </text>
              )}
              <rect
                x={margins.l + band * i}
                y={margins.t}
                width={band}
                height={ph}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                {...markProps(`${key}: ${fmt(model.series.reduce((a, s) => a + (model.cells[key]?.[s] ?? 0), 0))}`, (additive) => onMark(rows.filter((r) => keyOf(r) === key).map((r) => Number(r.__id)), additive))}
                onClick={(event) => onMark(rows.filter((r) => keyOf(r) === key).map((r) => Number(r.__id)), event.shiftKey || event.ctrlKey || event.metaKey)}
              >
                <title>{`${key}: ${fmt(model.series.reduce((a, s) => a + (model.cells[key]?.[s] ?? 0), 0))}`}</title>
              </rect>
            </g>
          );
        })}

        {model.series.map((s) => {
          const pts = model.order.map((k, i) => [X(i), Y(model.cells[k]?.[s] ?? 0)] as [number, number]);
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
          const areaD = isArea && pts.length
            ? `${d} L${pts[pts.length - 1][0].toFixed(1)},${margins.t + ph} L${pts[0][0].toFixed(1)},${margins.t + ph} Z`
            : null;
          const color = colorName ? colors[s] : '#2ba3ae';
          return (
            <g key={s}>
              {areaD && <path d={areaD} fill={color} fillOpacity={colorName ? 0.22 : 0.3} />}
              <path d={d} fill="none" stroke={color} strokeWidth={2} />
              {model.order.length <= 40 &&
                pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.3} fill={color} />)}
            </g>
          );
        })}

        <ReferenceLines
          lines={spec.refLines}
          y={Y}
          plot={{ l: margins.l, t: margins.t, w: pw, h: ph }}
          yDomain={[0, maxVal]}
          yName={`${agg.toUpperCase()}(${valueName})`}
        />

        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {xIsDate ? `${xName} (month)` : xName}
        </text>
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {`${agg.toUpperCase()}(${valueName})`}
        </text>
        {!rows.length && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2} textAnchor="middle" fontSize={11} fill="#7a838f">
            No rows match the current filters
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

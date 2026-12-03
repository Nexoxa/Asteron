import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot, histogram } from '../lib/agg';
import { fmt, linTicks, niceMax, safeMax } from '../lib/scale';
import { colorMap } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

export default function Bar({ rows, columns, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const valueName = spec.y;
  const colorName = spec.colorBy;
  const agg = spec.agg ?? 'sum';
  const xIsNumeric = !!columns.find((c) => c.name === xName && c.type === 'number');
  const binned = xIsNumeric && (spec.bins ?? 0) > 0;

  const model = useMemo(() => {
    if (!xName) return null;
    if (binned) {
      const values = rows.map((r) => Number(r[xName])).filter((v) => Number.isFinite(v));
      const bins = histogram(values, spec.bins ?? 12);
      return {
        rows: bins.map((b) => b.label),
        series: [''],
        cells: Object.fromEntries(bins.map((b) => [b.label, { '': b.value }])),
        rowTotals: Object.fromEntries(bins.map((b) => [b.label, b.value])),
        labels: bins.map((b) => b.label),
      };
    }
    const p = pivot(rows, xName, colorName, valueName, agg);
    return {
      rows: p.rowKeys,
      series: p.colKeys,
      cells: p.cells,
      rowTotals: p.rowTotals,
      labels: p.rowLabels,
    };
  }, [rows, xName, colorName, valueName, agg, xIsNumeric, binned, spec.bins]);

  const seriesColors = useMemo(() => (colorName ? colorMap(model?.series ?? []) : {}), [colorName, model]);
  const fillFor = (s: string) => (colorName ? seriesColors[s] ?? '#2ba3ae' : '#2ba3ae');

  if (!xName || (!valueName && agg !== 'count')) return <Hint text="Choose a category (X) and a measure (Y)." />;
  if (!model) return <Hint text="Nothing to plot." />;

  const horizontal = !!spec.horizontal;
  const legend = colorName ? model.series.map((s) => ({ label: s, color: seriesColors[s] })) : [];
  const margins = { l: horizontal ? 108 : 58, r: legend.length && !horizontal ? 128 : 22, t: 14, b: horizontal ? 34 : 56 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);

  const stacked = !!spec.stacked && model.series.length > 1;
  const totals = model.rows.map((r) => model.rowTotals[r] ?? 0);
  const cellValues = Object.values(model.cells).flatMap((c) => Object.values(c));
  const maxVal = stacked ? Math.max(1, safeMax(totals)) : Math.max(1, safeMax(cellValues));
  const domainMax = niceMax(maxVal);

  const band = (horizontal ? ph : pw) / Math.max(1, model.rows.length);
  const scale = (v: number) => (v / domainMax) * (horizontal ? pw : ph);
  const ticks = linTicks(0, domainMax, 5);

  const barThickness = stacked ? band * 0.66 : (band * 0.72) / Math.max(1, model.series.length);

  const toggle = (rowKey: string, additive: boolean) => {
    const ids = rows.filter((r) => String(r[xName]) === rowKey).map((r) => Number(r.__id));
    onMark(ids, additive);
  };

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((t) => (
          <g key={`t${t}`}>
            {horizontal ? (
              <>
                <line x1={margins.l + scale(t)} x2={margins.l + scale(t)} y1={margins.t} y2={margins.t + ph} stroke="#eceef2" />
                <text x={margins.l + scale(t)} y={margins.t + ph + 14} textAnchor="middle" fontSize={10} fill="#5a626d">
                  {fmt(t, { compact: true })}
                </text>
              </>
            ) : (
              <>
                <line x1={margins.l} x2={margins.l + pw} y1={margins.t + ph - scale(t)} y2={margins.t + ph - scale(t)} stroke="#eceef2" />
                <text x={margins.l - 8} y={margins.t + ph - scale(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">
                  {fmt(t, { compact: true })}
                </text>
              </>
            )}
          </g>
        ))}

        {model.rows.map((rowKey, ri) => {
          const center = margins.t + band * ri + band / 2;
          const isMarkedRow = rows.some((r) => String(r[xName]) === rowKey && marked.has(Number(r.__id)));
          let acc = 0;
          return (
            <g key={rowKey} style={{ cursor: 'pointer' }} {...markProps(`${rowKey}: ${fmt(model.rowTotals[rowKey] ?? 0, { compact: true })}`, (additive) => toggle(rowKey, additive))} onClick={(event) => toggle(rowKey, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${rowKey}: ${fmt(model.rowTotals[rowKey] ?? 0, { compact: true })}`}</title>
              {model.series.map((s, si) => {
                const v = model.cells[rowKey]?.[s] ?? 0;
                if (stacked) {
                  const start = acc;
                  acc += v;
                  const len = scale(v);
                  return horizontal ? (
                    <rect key={s} x={margins.l + scale(start)} y={center - band * 0.33} width={Math.max(0, len)} height={band * 0.66}
                      fill={fillFor(s)} opacity={isMarkedRow ? 1 : 0.86} stroke={isMarkedRow ? '#1c2430' : 'none'} strokeWidth={0.8} />
                  ) : (
                    <rect key={s} x={margins.l + band * ri + band * 0.17} y={margins.t + ph - scale(start) - len} width={band * 0.66} height={Math.max(0, len)}
                      fill={fillFor(s)} opacity={isMarkedRow ? 1 : 0.86} stroke={isMarkedRow ? '#1c2430' : 'none'} strokeWidth={0.8} />
                  );
                }
                const len = scale(v);
                const offset = si * barThickness;
                return horizontal ? (
                  <rect key={s} x={margins.l} y={center - (model.series.length * barThickness) / 2 + offset} width={Math.max(0, len)} height={Math.max(1, barThickness - 1.5)}
                    fill={fillFor(s)} opacity={isMarkedRow ? 1 : 0.86} />
                ) : (
                  <rect key={s} x={margins.l + band * ri + (band - barThickness * model.series.length) / 2 + offset} y={margins.t + ph - len}
                    width={Math.max(1, barThickness - 1.5)} height={Math.max(0, len)} fill={fillFor(s)} opacity={isMarkedRow ? 1 : 0.86} />
                );
              })}
              {spec.showLabels && !stacked && model.rows.length <= 40 &&
                model.series.map((s, si) => {
                  const v = model.cells[rowKey]?.[s] ?? 0;
                  const len = scale(v);
                  if (!v || len < 14) return null;
                  const offset = si * barThickness;
                  return horizontal ? (
                    <text key={`lb-${s}`} x={margins.l + len + 4} y={center - (model.series.length * barThickness) / 2 + offset + barThickness / 2 + 3} fontSize={9} fill="#3c444e" pointerEvents="none">
                      {fmt(v, { compact: true })}
                    </text>
                  ) : (
                    <text key={`lb-${s}`} x={margins.l + band * ri + (band - barThickness * model.series.length) / 2 + offset + barThickness / 2} y={margins.t + ph - len - 3} textAnchor="middle" fontSize={9} fill="#3c444e" pointerEvents="none">
                      {fmt(v, { compact: true })}
                    </text>
                  );
                })}
              {spec.showLabels && stacked && model.rows.length <= 40 && (
                <text
                  x={horizontal ? margins.l + scale(model.rowTotals[rowKey] ?? 0) + 4 : margins.l + band * ri + band / 2}
                  y={horizontal ? center + 3 : margins.t + ph - scale(model.rowTotals[rowKey] ?? 0) - 3}
                  textAnchor={horizontal ? 'start' : 'middle'}
                  fontSize={9}
                  fill="#3c444e"
                  pointerEvents="none"
                >
                  {fmt(model.rowTotals[rowKey] ?? 0, { compact: true })}
                </text>
              )}
            </g>
          );
        })}

        {model.labels.map((label, ri) => {
          const center = margins.t + band * ri + band / 2;
          const maxChars = Math.max(6, Math.floor((horizontal ? margins.l : band) / 6));
          const short = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
          return horizontal ? (
            <text key={label + ri} x={margins.l - 8} y={center + 3} textAnchor="end" fontSize={10} fill="#46505b">
              {short}
            </text>
          ) : (
            <text key={label + ri} x={margins.l + band * ri + band / 2} y={margins.t + ph + 14} textAnchor="end" fontSize={10} fill="#46505b"
              transform={`rotate(-32, ${margins.l + band * ri + band / 2}, ${margins.t + ph + 14})`}>
              {short}
            </text>
          );
        })}

        <text x={margins.l + pw / 2} y={height - 4} textAnchor="middle" fontSize={10.5} fill="#46505b">
          {binned ? `${xName} (binned)` : xName}
        </text>
        {horizontal ? (
          <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
            {valueName ?? 'Count'}
          </text>
        ) : (
          <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">
            {`${agg.toUpperCase()}(${valueName ?? 'rows'})`}
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

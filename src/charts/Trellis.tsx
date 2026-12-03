import { useId, useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { extent, fmt, linTicks, niceMax } from '../lib/scale';
import { ChartWrap, Hint, Legend, markProps } from './primitives';
import { colorMap } from '../lib/colors';
import { groupPanels } from '../lib/trellis';

export default function Trellis({ rows, columns, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const yName = spec.y;
  const panelField = spec.panelBy ?? spec.colorBy;
  const colorField = spec.panelBy ? spec.colorBy : undefined;
  const agg = spec.agg ?? 'sum';
  const clipBase = `trellis-${useId().replace(/:/g, '')}`;
  const xNumeric = columns.find((c) => c.name === xName)?.type === 'number';
  const yNumeric = columns.find((c) => c.name === yName)?.type === 'number';
  const scatterMode = !!xNumeric && !!yNumeric;

  const grouped = useMemo(() => groupPanels(rows, panelField, 12), [rows, panelField]);
  const panels = useMemo(() => {
    if (!xName || !yName) return [];
    return grouped.panels.map(({ key, rows: rs }) => {
      if (scatterMode) {
        const pts = rs
          .map((r) => ({
            id: Number(r.__id),
            x: Number(r[xName]),
            y: Number(r[yName]),
            c: colorField ? String(r[colorField] ?? '') : '',
          }))
          .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
        return { key, rows: rs, pts, bars: [] as { label: string; value: number; colorKey: string }[] };
      }
      const p = pivot(rs, xName, colorField, yName, agg);
      const bars = p.rowKeys.flatMap((label) => {
        if (!colorField) return [{ label, value: p.rowTotals[label] ?? 0, colorKey: '' }];
        return p.colKeys.map((colorKey) => ({ label, value: p.cells[label]?.[colorKey] ?? 0, colorKey }));
      });
      return { key, rows: rs, pts: [] as { id: number; x: number; y: number; c: string }[], bars };
    });
  }, [grouped, xName, yName, colorField, agg, scatterMode]);

  const colorKeys = Array.from(
    new Set(
      panels
        .flatMap((panel) => [...panel.pts.map((pt) => pt.c), ...panel.bars.map((bar) => bar.colorKey)])
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const colors = colorMap(colorKeys);
  const legend = colorField ? colorKeys.map((label) => ({ label, color: colors[label] })) : [];
  const sharedLabels = Array.from(new Set(panels.flatMap((panel) => panel.bars.map((bar) => bar.label)))).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  const sharedSeries = colorField ? colorKeys : [''];

  if (!xName || !yName) return <Hint text="Choose X and Y; Panel by splits the panels and Color by colors the marks." />;

  const totalPanels = grouped.total;
  const n = Math.max(1, panels.length);
  const cols = n <= 2 ? n : n <= 4 ? 2 : 3;
  const rowsCount = Math.ceil(n / cols);
  const gap = 8;
  const titleH = 16;
  const panelW = (width - (cols - 1) * gap) / cols;
  const panelH = (height - 14 - (rowsCount - 1) * gap) / rowsCount;

  const sharedY = scatterMode
    ? extent(panels.flatMap((p) => p.pts.map((pt) => pt.y)))
    : [0, niceMax(Math.max(1, ...panels.flatMap((p) => p.bars.map((b) => b.value))))];
  const sharedX = scatterMode ? extent(panels.flatMap((p) => p.pts.map((pt) => pt.x))) : [0, 0];
  const yTicks = scatterMode ? linTicks(sharedY[0], sharedY[1], 4) : linTicks(0, sharedY[1], 4);

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        {panels.map((panel, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const px = col * (panelW + gap);
          const py = row * (panelH + gap);
          const innerW = panelW;
          const innerH = panelH - titleH;
          const clipId = `${clipBase}-${idx}`;
          const px0 = 34;
          const py0 = 6;
          const plotW = Math.max(10, innerW - px0 - 8);
          const plotH = Math.max(10, innerH - py0 - 20);
          const isMarked = panel.rows.some((r) => marked.has(Number(r.__id)));

          return (
            <g key={panel.key}>
              <defs>
                <clipPath id={clipId}>
                  <rect x={px + px0} y={py + py0} width={plotW} height={plotH} />
                </clipPath>
              </defs>
              <rect x={px + 0.5} y={py + 0.5} width={innerW - 1} height={innerH - 1} fill="#fcfdfd" stroke={isMarked ? '#187f8a' : '#dfe5ea'} />
              <text
                x={px + 6}
                y={py + 11}
                fontSize={9.5}
                fill={isMarked ? '#0f6d76' : '#46505b'}
                style={{ fontWeight: 600, cursor: 'pointer' }}
                {...markProps(`${panel.key}: ${panel.rows.length} rows`, (additive) => onMark(panel.rows.map((r) => Number(r.__id)), additive))}
                onClick={(event) => onMark(panel.rows.map((r) => Number(r.__id)), event.shiftKey || event.ctrlKey || event.metaKey)}
              >
                {panel.key.length > Math.floor(innerW / 6) ? panel.key.slice(0, Math.floor(innerW / 6)) + '…' : panel.key}
              </text>

              {yTicks.map((t) => {
                const y = py + py0 + plotH - ((t - sharedY[0]) / (sharedY[1] - sharedY[0] || 1)) * plotH;
                return (
                  <g key={t}>
                    <line x1={px + px0} x2={px + px0 + plotW} y1={y} y2={y} stroke="#eef1f4" />
                    {col === 0 && (
                      <text x={px + px0 - 4} y={y + 3} textAnchor="end" fontSize={8} fill="#8a939d">
                        {fmt(t, { compact: true })}
                      </text>
                    )}
                  </g>
                );
              })}

              {scatterMode ? (
                <g clipPath={`url(#${clipId})`}>
                  {panel.pts.map((pt) => {
                    const X = px + px0 + ((pt.x - sharedX[0]) / (sharedX[1] - sharedX[0] || 1)) * plotW;
                    const Y = py + py0 + plotH - ((pt.y - sharedY[0]) / (sharedY[1] - sharedY[0] || 1)) * plotH;
                    return (
                      <circle
                        key={pt.id}
                        cx={X}
                        cy={Y}
                        r={marked.has(pt.id) ? 3.2 : 2.1}
                        fill={marked.has(pt.id) ? '#1c2430' : (colorField ? colors[pt.c] : '#2ba3ae')}
                        fillOpacity={marked.size && !marked.has(pt.id) ? 0.18 : 0.6}
                      >
                        <title>{`${xName}: ${pt.x}\n${yName}: ${pt.y}`}</title>
                      </circle>
                    );
                  })}
                </g>
              ) : (
                <g clipPath={`url(#${clipId})`}>
                  {panel.bars.map((b, bi) => {
                    const step = plotW / Math.max(1, sharedLabels.length);
                    const bw = Math.max(1, (step / Math.max(1, sharedSeries.length)) * 0.78);
                    const bh = ((b.value - 0) / (sharedY[1] || 1)) * plotH;
                    const labelIndex = Math.max(0, sharedLabels.indexOf(b.label));
                    const seriesIndex = Math.max(0, sharedSeries.indexOf(b.colorKey));
                    const groupStart = px + px0 + labelIndex * step + (step - bw * sharedSeries.length) / 2;
                    const x = groupStart + seriesIndex * bw;
                    const ids = rows
                      .filter(
                        (r) =>
                          String(r[xName]) === b.label &&
                          (!colorField || String(r[colorField] ?? '') === b.colorKey) &&
                          (!panelField || String(r[panelField] ?? '(empty)') === panel.key)
                      )
                      .map((r) => Number(r.__id));
                    return (
                      <rect
                        key={`${b.label}-${b.colorKey}-${bi}`}
                        x={x}
                        y={py + py0 + plotH - bh}
                        width={bw}
                        height={Math.max(0, bh)}
                        fill={colorField ? colors[b.colorKey] : '#2ba3ae'}
                        fillOpacity={0.82}
                        style={{ cursor: 'pointer' }}
                        {...markProps(`${b.label}${b.colorKey ? ` · ${b.colorKey}` : ''}: ${fmt(b.value)}`, (additive) => onMark(ids, additive))}
                        onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}
                      >
                        <title>{`${b.label}${b.colorKey ? ` · ${b.colorKey}` : ''}: ${fmt(b.value)}`}</title>
                      </rect>
                    );
                  })}
                  {sharedLabels.map((label, li) => {
                    const stride = Math.ceil(sharedLabels.length / 6);
                    if (stride > 1 && li % stride !== 0) return null;
                    const step = plotW / Math.max(1, sharedLabels.length);
                    return (
                      <text
                        key={`label-${label}`}
                        x={px + px0 + li * step + step / 2}
                        y={py + py0 + plotH + 11}
                        textAnchor="middle"
                        fontSize={8}
                        fill="#7a848f"
                      >
                        {label.length > 9 ? `${label.slice(0, 8)}…` : label}
                      </text>
                    );
                  })}
                </g>
              )}
              <line x1={px + px0} x2={px + px0 + plotW} y1={py + py0 + plotH} y2={py + py0 + plotH} stroke="#c9d2d9" />
            </g>
          );
        })}
        <text x={2} y={height - 2} fontSize={8.5} fill="#8a939d">
          {panelField ? `panels split by ${panelField}${colorField ? ` · colored by ${colorField}` : ''}` : 'single panel'}
          {totalPanels > panels.length ? ` · showing ${panels.length} of ${totalPanels}` : ''}
          {scatterMode ? ' · shared axes' : ''}
        </text>
      </svg>
    </ChartWrap>
  );
}

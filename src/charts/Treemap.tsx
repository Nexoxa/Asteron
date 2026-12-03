import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt } from '../lib/scale';
import { colorMap, ramp } from '../lib/colors';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

type Rect = { x: number; y: number; w: number; h: number };
type Item = { label: string; group: string; value: number };

function worstRatio(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  const mx = Math.max(...row);
  const mn = Math.min(...row);
  if (!s || !mn) return Infinity;
  return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
}

function squarify(values: number[], rect: Rect): Rect[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return [];
  const scaled = values.map((v) => (v / total) * rect.w * rect.h);
  const out: Rect[] = [];
  let r = { ...rect };
  let i = 0;
  while (i < scaled.length) {
    const row: number[] = [];
    const side = Math.min(r.w, r.h);
    let best = Infinity;
    while (i < scaled.length) {
      const candidate = [...row, scaled[i]];
      const w = worstRatio(candidate, side);
      if (w <= best + 1e-9) {
        row.push(scaled[i]);
        best = w;
        i++;
      } else break;
    }
    const rowSum = row.reduce((a, b) => a + b, 0);
    if (rowSum <= 0) break;
    if (r.w >= r.h) {
      const colW = rowSum / r.h;
      let y = r.y;
      for (const v of row) {
        const hh = (v / rowSum) * r.h;
        out.push({ x: r.x, y, w: colW, h: hh });
        y += hh;
      }
      r = { x: r.x + colW, y: r.y, w: r.w - colW, h: r.h };
    } else {
      const rowH = rowSum / r.w;
      let x = r.x;
      for (const v of row) {
        const ww = (v / rowSum) * r.w;
        out.push({ x, y: r.y, w: ww, h: rowH });
        x += ww;
      }
      r = { x: r.x, y: r.y + rowH, w: r.w, h: r.h - rowH };
    }
    if (r.w < 0.6 || r.h < 0.6) break;
  }
  return out;
}

export default function Treemap({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const labelName = spec.x;
  const groupName = spec.colorBy;
  const valueName = spec.y;
  const agg = spec.agg ?? 'sum';

  const items = useMemo<Item[]>(() => {
    if (!labelName) return [];
    const p = pivot(rows, labelName, groupName, valueName, agg);
    const out: Item[] = [];
    for (const rk of p.rowKeys) {
      if (groupName) {
        // One cell per (group, item) pair so a value that spans several groups stays truthful.
        for (const gk of p.colKeys) {
          const v = p.cells[rk]?.[gk] ?? 0;
          if (v > 0) out.push({ label: rk, group: gk, value: v });
        }
      } else {
        const v = p.rowTotals[rk] ?? 0;
        if (v > 0) out.push({ label: rk, group: '', value: v });
      }
    }
    return out.sort((a, b) => b.value - a.value);
  }, [rows, labelName, groupName, valueName, agg]);

  const groups = useMemo(() => {
    if (!groupName) return ['All'];
    const set = new Set(items.map((d) => d.group));
    return Array.from(set).sort();
  }, [items, groupName]);
  const colors = useMemo(() => colorMap(groups), [groups]);

  if (!labelName || !valueName) return <Hint text="Choose a category (X), a measure (Y) and optionally a group (Color by)." />;

  const pad = 8;
  const w = Math.max(20, width - pad * 2);
  const h = Math.max(20, height - pad * 2);
  const groupTotals = groups.map((g) => ({ g, v: items.filter((i) => i.group === g).reduce((a, b) => a + b.value, 0) }));
  const outer = squarify(groupTotals.map((d) => d.v), { x: pad, y: pad, w, h });

  const legend = groupName ? groups.map((g) => ({ label: g, color: colors[g] })) : [];
  const total = items.reduce((a, b) => a + b.value, 0) || 1;

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        {outer.map((rect, gi) => {
          const group = groupTotals[gi]?.g ?? 'All';
          const members = items.filter((i) => i.group === group);
          const headerH = groupName ? 15 : 0;
          const inner = squarify(
            members.map((m) => m.value),
            { x: rect.x + 2, y: rect.y + headerH + 2, w: Math.max(0, rect.w - 4), h: Math.max(0, rect.h - headerH - 4) }
          );
          const baseColor = groupName ? colors[group] : '#2ba3ae';
          return (
            <g key={group}>
              {groupName && rect.w > 28 && rect.h > 20 && (
                <text x={rect.x + 4} y={rect.y + 11} fontSize={9.5} fill="#3c444e" style={{ fontWeight: 600 }}>
                  {group.length > Math.floor(rect.w / 5.5) ? group.slice(0, Math.floor(rect.w / 5.5)) + '…' : group}
                </text>
              )}
              {inner.map((cell, idx) => {
                const m = members[idx];
                if (!m) return null;
                const ids = rows
                  .filter((r) => String(r[labelName]) === m.label && (!groupName || String(r[groupName]) === group))
                  .map((r) => Number(r.__id));
                const isMarked = ids.some((id) => marked.has(id));
                const rank = members.length > 1 ? idx / (members.length - 1) : 0;
                const fill = groupName ? baseColor : ramp(Math.min(1, Math.max(0, 1 - m.value / (items[0]?.value || 1)) * 0.9));
                return (
                  <g key={m.label} style={{ cursor: 'pointer' }} {...markProps(`${m.label}: ${fmt(m.value, { compact: true })}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
                    <title>{`${m.label}: ${fmt(m.value, { compact: true })} (${((m.value / total) * 100).toFixed(1)}%)`}</title>
                    <rect x={cell.x + 0.6} y={cell.y + 0.6} width={Math.max(0, cell.w - 1.2)} height={Math.max(0, cell.h - 1.2)}
                      fill={fill} fillOpacity={groupName ? 0.35 + 0.65 * (1 - rank * 0.5) : 0.85}
                      stroke={isMarked ? '#1c2430' : '#ffffff'} strokeWidth={isMarked ? 1.8 : 1} />
                    {cell.w > 62 && cell.h > 26 && (
                      <text x={cell.x + 4} y={cell.y + 14} fontSize={9.5} fill="#1f242a" pointerEvents="none">
                        {m.label.length > Math.floor(cell.w / 5.6) ? m.label.slice(0, Math.max(3, Math.floor(cell.w / 5.6) - 1)) + '…' : m.label}
                      </text>
                    )}
                    {cell.w > 44 && cell.h > 40 && (
                      <text x={cell.x + 4} y={cell.y + 26} fontSize={9} fill="#4a525c" pointerEvents="none">
                        {fmt(m.value, { compact: true })}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {!items.length && <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={11} fill="#7a838f">No rows match the current filters</text>}
      </svg>
    </ChartWrap>
  );
}

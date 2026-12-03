import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { fmt } from '../lib/scale';
import { ChartWrap, Hint, Legend, markProps } from './primitives';

type Node = { label: string; side: 's' | 't'; weight: number; ids: Set<number>; x: number; y: number; r: number };
type Edge = { s: string; t: string; weight: number; ids: number[] };

export default function Network({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const sourceName = spec.x;
  const targetName = spec.y;
  const weightName = spec.sizeBy;

  const model = useMemo(() => {
    if (!sourceName || !targetName) return null;
    const nodeMap = new Map<string, { label: string; side: 's' | 't'; weight: number; ids: Set<number> }>();
    const edgeMap = new Map<string, { s: string; t: string; weight: number; ids: number[] }>();

    const addNode = (label: string, side: 's' | 't', weight: number, id: number) => {
      const key = `${side}:${label}`;
      let n = nodeMap.get(key);
      if (!n) {
        n = { label, side, weight: 0, ids: new Set() };
        nodeMap.set(key, n);
      }
      n.weight += weight;
      n.ids.add(id);
    };

    for (const row of rows) {
      const s = String(row[sourceName] ?? '');
      const t = String(row[targetName] ?? '');
      if (!s || !t || s === t) continue;
      const raw = weightName ? Number(row[weightName]) : 1;
      const w = Number.isFinite(raw) ? Math.max(0, raw) : 0;
      const id = Number(row.__id);
      let e = edgeMap.get(`${s}\u0001${t}`);
      if (!e) {
        e = { s, t, weight: 0, ids: [] };
        edgeMap.set(`${s}\u0001${t}`, e);
      }
      e.weight += w;
      e.ids.push(id);
      addNode(s, 's', w, id);
      addNode(t, 't', w, id);
    }

    const sources = Array.from(nodeMap.values()).filter((n) => n.side === 's').sort((a, b) => b.weight - a.weight).slice(0, 26);
    const targets = Array.from(nodeMap.values()).filter((n) => n.side === 't').sort((a, b) => b.weight - a.weight).slice(0, 26);
    const keep = new Set([...sources, ...targets].map((n) => `${n.side}:${n.label}`));
    const edges = Array.from(edgeMap.values())
      .filter((e) => keep.has(`s:${e.s}`) && keep.has(`t:${e.t}`))
      .sort((a, b) => b.weight - a.weight);
    return { sources, targets, edges };
  }, [rows, sourceName, targetName, weightName]);

  if (!sourceName || !targetName) return <Hint text="Choose a source column (X) and a target column (Y)." />;
  if (!model) return <Hint text="Nothing to plot." />;

  const margins = { l: 8, r: 8, t: 16, b: 22 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const xL = margins.l + Math.min(150, pw * 0.24);
  const xR = width - margins.r - Math.min(150, pw * 0.24);

  const maxNode = Math.max(1, ...model.sources.map((n) => n.weight), ...model.targets.map((n) => n.weight));
  const maxEdge = Math.max(1, ...model.edges.map((e) => e.weight));

  const place = (list: typeof model.sources, x: number) => {
    const n = list.length;
    return list.map((node, i) => {
      const y = margins.t + (ph * (i + 1)) / (n + 1);
      const r = 4 + Math.sqrt(node.weight / maxNode) * 14;
      return { ...node, x, y, r };
    });
  };
  const sources = place(model.sources, xL);
  const targets = place(model.targets, xR);
  const byKey = new Map<string, Node>();
  sources.forEach((n) => byKey.set(`s:${n.label}`, n));
  targets.forEach((n) => byKey.set(`t:${n.label}`, n));

  const legend = [
    { label: `${sourceName} (source)`, color: '#2ba3ae' },
    { label: `${targetName} (target)`, color: '#e8388f' },
  ];

  const labelFor = (n: Node) => (n.label.length > 18 ? n.label.slice(0, 17) + '…' : n.label);
  const showEdgeLabels = model.edges.length <= 6;

  return (
    <ChartWrap legend={<Legend items={legend} />}>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t - 8} width={pw} height={ph + 8} fill="#fcfdfd" stroke="#e4e9ee" />

        {model.edges.map((e, i) => {
          const a = byKey.get(`s:${e.s}`);
          const b = byKey.get(`t:${e.t}`);
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2;
          const w = 0.8 + (e.weight / maxEdge) * 4.5;
          const isMarked = e.ids.some((id) => marked.has(id));
          return (
            <g key={`${e.s}-${e.t}-${i}`} style={{ cursor: 'pointer' }} {...markProps(`${e.s} to ${e.t}: ${fmt(e.weight, { compact: true })}`, (additive) => onMark(e.ids, additive))} onClick={(event) => onMark(e.ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <path
                d={`M${a.x + a.r},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x - b.r},${b.y}`}
                fill="none"
                stroke={isMarked ? '#1c2430' : '#7d97a6'}
                strokeWidth={w}
                strokeOpacity={marked.size ? (isMarked ? 0.85 : 0.12) : 0.3}
              />
              <title>{`${e.s} → ${e.t}: ${fmt(e.weight, { compact: true })}${weightName ? ` ${spec.agg ?? 'sum'}(${weightName})` : ' rows'}`}</title>
              {showEdgeLabels && e.weight / maxEdge > 0.35 && (
                <text x={mx} y={(a.y + b.y) / 2 - 3} textAnchor="middle" fontSize={8.5} fill="#6a737e">
                  {fmt(e.weight, { compact: true })}
                </text>
              )}
            </g>
          );
        })}

        {[...sources, ...targets].map((n) => {
          const isMarked = Array.from(n.ids).some((id) => marked.has(id));
          return (
            <g key={`${n.side}:${n.label}`} style={{ cursor: 'pointer' }} {...markProps(`${n.label}: ${fmt(n.weight, { compact: true })}`, (additive) => onMark(Array.from(n.ids), additive))} onClick={(event) => onMark(Array.from(n.ids), event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${n.label}\n${fmt(n.weight, { compact: true })} ${weightName ? `${spec.agg ?? 'sum'}(${weightName})` : 'rows'}`}</title>
              <circle cx={n.x} cy={n.y} r={isMarked ? n.r + 1.6 : n.r} fill={n.side === 's' ? '#2ba3ae' : '#e8388f'}
                fillOpacity={marked.size && !isMarked ? 0.28 : 0.85} stroke={isMarked ? '#1c2430' : '#ffffff'} strokeWidth={isMarked ? 1.8 : 1} />
              <text
                x={n.side === 's' ? n.x - n.r - 5 : n.x + n.r + 5}
                y={n.y + 3}
                textAnchor={n.side === 's' ? 'end' : 'start'}
                fontSize={9.5}
                fill="#3c454f"
              >
                {labelFor(n)}
              </text>
            </g>
          );
        })}

        <text x={margins.l + 4} y={height - 6} fontSize={8.5} fill="#8a939d">
          {model.sources.length} sources · {model.targets.length} targets · {model.edges.length} links
          {weightName ? ` · width = ${spec.agg ?? 'sum'}(${weightName})` : ' · width = rows'}
        </text>
        {!model.edges.length && (
          <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={11} fill="#7a838f">
            No pairs match the current filters
          </text>
        )}
      </svg>
    </ChartWrap>
  );
}

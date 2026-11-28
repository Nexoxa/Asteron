import type { ReferenceLine } from '../lib/types';

type Props = {
  lines?: ReferenceLine[];
  x?: (value: number) => number;
  y?: (value: number) => number;
  plot: { l: number; t: number; w: number; h: number };
  xDomain?: [number, number];
  yDomain?: [number, number];
  xLog?: boolean;
  yLog?: boolean;
  xName?: string;
  yName?: string;
};

export default function ReferenceLines({ lines, x, y, plot, xDomain, yDomain, xLog, yLog, xName, yName }: Props) {
  if (!lines?.length) return null;

  return (
    <g className="reference-lines" pointerEvents="none">
      {lines.map((line) => {
        if (!Number.isFinite(line.value)) return null;
        const color = line.color || '#b03a2e';

        if (line.axis === 'x' && x && xDomain) {
          const transformed = xLog ? Math.log10(line.value) : line.value;
          if (!Number.isFinite(transformed) || transformed < xDomain[0] || transformed > xDomain[1]) return null;
          const px = x(line.value);
          const nearRight = px > plot.l + plot.w - 110;
          const text = line.label?.trim() || `${xName ?? 'X'} = ${line.value}`;
          return (
            <g key={line.id}>
              <line x1={px} x2={px} y1={plot.t} y2={plot.t + plot.h} stroke={color} strokeWidth={1.4} strokeDasharray="6 4" />
              <text
                x={nearRight ? px - 4 : px + 4}
                y={plot.t + 11}
                textAnchor={nearRight ? 'end' : 'start'}
                fontSize={9.5}
                fontWeight={600}
                fill={color}
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {text}
              </text>
            </g>
          );
        }

        if (line.axis === 'y' && y && yDomain) {
          const transformed = yLog ? Math.log10(line.value) : line.value;
          if (!Number.isFinite(transformed) || transformed < yDomain[0] || transformed > yDomain[1]) return null;
          const py = y(line.value);
          const text = line.label?.trim() || `${yName ?? 'Y'} = ${line.value}`;
          return (
            <g key={line.id}>
              <line x1={plot.l} x2={plot.l + plot.w} y1={py} y2={py} stroke={color} strokeWidth={1.4} strokeDasharray="6 4" />
              <text
                x={plot.l + plot.w - 4}
                y={py - 4}
                textAnchor="end"
                fontSize={9.5}
                fontWeight={600}
                fill={color}
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {text}
              </text>
            </g>
          );
        }

        return null;
      })}
    </g>
  );
}

import type { ReferenceBand, ReferenceLine, ReferenceMarker } from '../lib/types';
import type { Domain } from '../lib/annotations';
import { bandExtent, inDomain, orderedBand } from '../lib/annotations';
import { fmt } from '../lib/scale';

type Props = {
  lines?: ReferenceLine[];
  bands?: ReferenceBand[];
  markers?: ReferenceMarker[];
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

const DEFAULT_COLOR = '#b03a2e';

/** Raw-data domain behind a scale's (possibly log) domain. */
function rawDomain(domain: Domain, log?: boolean): Domain {
  return log ? [Math.pow(10, domain[0]), Math.pow(10, domain[1])] : domain;
}

function Label({ x, y, text, color, anchor = 'start' }: { x: number; y: number; text: string; color: string; anchor?: 'start' | 'end' }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={9.5}
      fontWeight={600}
      fill={color}
      stroke="#ffffff"
      strokeWidth={3}
      paintOrder="stroke"
    >
      {text}
    </text>
  );
}

export default function ReferenceMarks({ lines, bands, markers, x, y, plot, xDomain, yDomain, xLog, yLog, xName, yName }: Props) {
  if (!lines?.length && !bands?.length && !markers?.length) return null;
  const rawX = xDomain ? rawDomain(xDomain, xLog) : undefined;
  const rawY = yDomain ? rawDomain(yDomain, yLog) : undefined;

  return (
    <g className="reference-marks" pointerEvents="none">
      {bands?.map((band) => {
        const color = band.color || DEFAULT_COLOR;
        const isX = band.axis === 'x';
        const scale = isX ? x : y;
        const domain = isX ? rawX : rawY;
        if (!scale || !domain) return null;
        const extent = bandExtent(band.from, band.to, domain);
        if (!extent) return null;

        const [lo, hi] = orderedBand(band.from, band.to);
        const text = band.label?.trim() || `${isX ? xName ?? 'X' : yName ?? 'Y'} ${fmt(lo)}–${fmt(hi)}`;
        if (isX) {
          const left = scale(extent[0]);
          const width = Math.max(1, scale(extent[1]) - left);
          return (
            <g key={band.id}>
              <rect x={left} y={plot.t} width={width} height={plot.h} fill={color} fillOpacity={0.1} stroke={color} strokeOpacity={0.4} strokeDasharray="3 3" />
              <Label x={Math.min(left + 4, plot.l + plot.w - 4)} y={plot.t + 11} text={text} color={color} />
            </g>
          );
        }
        const bottom = scale(extent[0]);
        const top = scale(extent[1]);
        return (
          <g key={band.id}>
            <rect x={plot.l} y={top} width={plot.w} height={Math.max(1, bottom - top)} fill={color} fillOpacity={0.1} stroke={color} strokeOpacity={0.4} strokeDasharray="3 3" />
            <Label x={plot.l + 4} y={top + 11} text={text} color={color} />
          </g>
        );
      })}

      {lines?.map((line) => {
        if (!Number.isFinite(line.value)) return null;
        const color = line.color || DEFAULT_COLOR;

        if (line.axis === 'x' && x && rawX) {
          if (!inDomain(line.value, rawX)) return null;
          const px = x(line.value);
          const nearRight = px > plot.l + plot.w - 110;
          const text = line.label?.trim() || `${xName ?? 'X'} = ${line.value}`;
          return (
            <g key={line.id}>
              <line x1={px} x2={px} y1={plot.t} y2={plot.t + plot.h} stroke={color} strokeWidth={1.4} strokeDasharray="6 4" />
              <Label x={nearRight ? px - 4 : px + 4} y={plot.t + 11} text={text} color={color} anchor={nearRight ? 'end' : 'start'} />
            </g>
          );
        }

        if (line.axis === 'y' && y && rawY) {
          if (!inDomain(line.value, rawY)) return null;
          const py = y(line.value);
          const text = line.label?.trim() || `${yName ?? 'Y'} = ${line.value}`;
          return (
            <g key={line.id}>
              <line x1={plot.l} x2={plot.l + plot.w} y1={py} y2={py} stroke={color} strokeWidth={1.4} strokeDasharray="6 4" />
              <Label x={plot.l + plot.w - 4} y={py - 4} text={text} color={color} anchor="end" />
            </g>
          );
        }

        return null;
      })}

      {markers?.map((marker) => {
        if (!x || !y || !rawX || !rawY) return null;
        if (!inDomain(marker.x, rawX) || !inDomain(marker.y, rawY)) return null;
        const px = x(marker.x);
        const py = y(marker.y);
        const color = marker.color || DEFAULT_COLOR;
        const text = marker.label?.trim() || `${xName ?? 'X'} ${fmt(marker.x)} · ${yName ?? 'Y'} ${fmt(marker.y)}`;
        return (
          <g key={marker.id}>
            <rect x={px - 4.5} y={py - 4.5} width={9} height={9} transform={`rotate(45 ${px} ${py})`} fill={color} stroke="#ffffff" strokeWidth={1.4} />
            <Label x={px + 8} y={py - 6} text={text} color={color} />
          </g>
        );
      })}
    </g>
  );
}

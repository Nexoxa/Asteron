import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChartProps } from '../lib/types';
import { colorMap, continuousRamp, heatRamp, CONTINUOUS_COLORS, HEAT_COLORS } from '../lib/colors';
import { extent, fmt, median } from '../lib/scale';
import { stdDev, variance } from '../lib/stats';
import { featureLines, featureRings, isLineFeature, layerBounds, loadBasemap, mercator, regionKey, visibleMapLayers, type GeoFeature, type MapLayer } from '../lib/geo';
import { ChartWrap, GradientLegend, Hint, Legend, markProps } from './primitives';

type Group = { lat: number; lon: number; c: string; cv: number; ids: number[]; value: number; count: number };
type View = { k: number; tx: number; ty: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function aggNumbers(vals: number[], agg: string): number {
  const nums = vals.filter((v) => Number.isFinite(v));
  if (!nums.length) return 0;
  switch (agg) {
    case 'avg':
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    case 'min':
      return Math.min(...nums);
    case 'max':
      return Math.max(...nums);
    case 'median':
      return median(nums);
    case 'stdev':
      return stdDev(nums);
    case 'var':
      return variance(nums);
    case 'distinct':
      return new Set(nums).size;
    case 'count':
      return nums.length;
    default:
      return nums.reduce((a, b) => a + b, 0);
  }
}

export default function MapChart({ rows, columns, spec, mapLayer, mapLayers, showBasemap = true, marked, onMark, width, height }: ChartProps) {
  const layers = useMemo(() => {
    const visible = visibleMapLayers(mapLayers?.length ? mapLayers : mapLayer ? [mapLayer] : []);
    // Reference layers sit beneath feature layers; the layer dialog orders each group.
    return [...visible].sort((a, b) => (a.kind === 'reference' ? 0 : 1) - (b.kind === 'reference' ? 0 : 1));
  }, [mapLayers, mapLayer]);
  const latName = spec.x;
  const lonName = spec.y;
  const colorName = spec.colorBy;
  const colorIsNumeric = !!colorName && columns.find((c) => c.name === colorName)?.type === 'number';
  const sizeName = spec.sizeBy;
  const mode = spec.mapMode ?? 'markers';
  const heat = mode === 'heat';
  const choropleth = mode === 'choropleth';
  const regionName = choropleth ? colorName : undefined;
  const agg = spec.agg ?? 'sum';
  const clipId = `map-clip-${useId().replace(/:/g, '')}`;
  const heatId = `map-heat-${useId().replace(/:/g, '')}`;
  const [features, setFeatures] = useState<GeoFeature[] | null>(null);
  const [view, setView] = useState<View>({ k: 1, tx: 0, ty: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const pannedRef = useRef(false);

  const data = useMemo(() => {
    if (!latName || !lonName) return [];
    return rows
      .map((r) => ({ id: Number(r.__id), lat: Number(r[latName]), lon: Number(r[lonName]), c: colorName ? String(r[colorName]) : '', cv: colorName ? Number(r[colorName]) : 0, v: sizeName ? Number(r[sizeName]) : 1 }))
      .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lon));
  }, [rows, latName, lonName, colorName, sizeName]);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, { lat: number; lon: number; c: string; ids: number[]; vals: number[]; cvs: number[] }>();
    for (const d of data) {
      const key = `${d.lat.toFixed(3)}|${d.lon.toFixed(3)}|${d.c}`;
      let g = map.get(key);
      if (!g) {
        g = { lat: d.lat, lon: d.lon, c: d.c, ids: [], vals: [], cvs: [] };
        map.set(key, g);
      }
      g.ids.push(d.id);
      g.vals.push(d.v);
      if (Number.isFinite(d.cv)) g.cvs.push(d.cv);
    }
    return Array.from(map.values()).map((g) => ({
      lat: g.lat,
      lon: g.lon,
      c: g.c,
      cv: g.cvs.length ? g.cvs.reduce((a, b) => a + b, 0) / g.cvs.length : 0,
      ids: g.ids,
      count: g.ids.length,
      value: sizeName ? aggNumbers(g.vals, agg) : g.ids.length,
    }));
  }, [data, sizeName, agg]);

  const bounds = useMemo(() => {
    const layerExtent = layerBounds(layers);
    let lon0 = layerExtent ? layerExtent[0] : Infinity;
    let lon1 = layerExtent ? layerExtent[1] : -Infinity;
    let lat0 = layerExtent ? layerExtent[2] : Infinity;
    let lat1 = layerExtent ? layerExtent[3] : -Infinity;
    for (const d of data) {
      if (d.lon < lon0) lon0 = d.lon;
      if (d.lon > lon1) lon1 = d.lon;
      if (d.lat < lat0) lat0 = d.lat;
      if (d.lat > lat1) lat1 = d.lat;
    }
    return Number.isFinite(lon0) ? ([lon0, lon1, lat0, lat1] as const) : null;
  }, [data, layers]);

  const isUS = !bounds || (bounds[0] > -175 && bounds[1] < -50 && bounds[2] > 10 && bounds[3] < 76);

  useEffect(() => {
    if (!showBasemap) {
      setFeatures([]);
      return;
    }
    let alive = true;
    setFeatures(null);
    loadBasemap(isUS ? 'us' : 'world').then((g) => {
      if (alive) setFeatures(g?.features ?? []);
    });
    return () => {
      alive = false;
    };
  }, [isUS, showBasemap]);

  const layerKey = layers.map((layer) => `${layer.id}:${layer.visible}`).join('|');
  useEffect(() => {
    setView({ k: 1, tx: 0, ty: 0 });
  }, [layerKey, showBasemap, isUS]);

  const regions = useMemo(() => {
    const out = new Map<string, { ids: number[]; value: number }>();
    if (!regionName) return out;
    const grouped = new Map<string, { vals: number[]; ids: number[] }>();
    for (const r of rows) {
      const key = regionKey(String(r[regionName] ?? ''));
      if (!key) continue;
      let g = grouped.get(key);
      if (!g) {
        g = { vals: [], ids: [] };
        grouped.set(key, g);
      }
      g.ids.push(Number(r.__id));
      if (sizeName) {
        const v = Number(r[sizeName]);
        if (Number.isFinite(v)) g.vals.push(v);
      }
    }
    for (const [key, g] of grouped) out.set(key, { ids: g.ids, value: sizeName ? aggNumbers(g.vals, agg) : g.ids.length });
    return out;
  }, [rows, regionName, sizeName, agg]);
  const regionValues = Array.from(regions.values()).map((r) => r.value);
  const [regionMin, regionMax] = extent(regionValues);
  const regionColor = (value: number) => continuousRamp((value - regionMin) / (regionMax - regionMin || 1));

  const colors = colorMap(Array.from(new Set(data.map((d) => d.c))));
  const legend = colorName && !colorIsNumeric
    ? Object.keys(colors).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((label) => ({ label, color: colors[label] }))
    : [];
  const colorValues = groups.map((g) => g.cv).filter((v) => Number.isFinite(v));
  const colorMin = colorValues.length ? Math.min(...colorValues) : 0;
  const colorMax = colorValues.length ? Math.max(...colorValues) : 1;
  const colorFor = (g: Group) =>
    colorIsNumeric ? continuousRamp((g.cv - colorMin) / (colorMax - colorMin || 1)) : colorName ? colors[g.c] : '#2ba3ae';
  const maxCount = Math.max(1, ...groups.map((g) => g.count));
  const margins = { l: 20, r: heat || colorName || choropleth ? 118 : 16, t: 18, b: 24 };
  const pw = Math.max(20, width - margins.l - margins.r);
  const ph = Math.max(20, height - margins.t - margins.b);

  const [bLon0, bLon1, bLat0, bLat1] = bounds ?? [-125, -66, 24, 50];
  const padLon = (bLon1 - bLon0) * 0.08 || 2;
  const padLat = (bLat1 - bLat0) * 0.08 || 2;
  const L0 = bLon0 - padLon;
  const L1 = bLon1 + padLon;
  const A0 = bLat0 - padLat;
  const A1 = bLat1 + padLat;

  const xMin = (L0 * Math.PI) / 180;
  const xMax = (L1 * Math.PI) / 180;
  const yTop = mercator(A1);
  const yBottom = mercator(A0);
  const scale = Math.min(pw / (xMax - xMin || 1), ph / (yTop - yBottom || 1));
  const offX = margins.l + (pw - (xMax - xMin) * scale) / 2;
  const offY = margins.t + (ph - (yTop - yBottom) * scale) / 2;
  const ox = margins.l + pw / 2;
  const oy = margins.t + ph / 2;
  const baseX = (lon: number) => offX + ((lon * Math.PI) / 180 - xMin) * scale;
  const baseY = (lat: number) => offY + (yTop - mercator(lat)) * scale;
  const SX = (lon: number) => (baseX(lon) - ox) * view.k + ox + view.tx;
  const SY = (lat: number) => (baseY(lat) - oy) * view.k + oy + view.ty;

  const changeZoom = (prev: View, factor: number, mx: number, my: number): View => {
    const k = clamp(prev.k * factor, 1, 16);
    if (k <= 1.001) return { k: 1, tx: 0, ty: 0 };
    if (Math.abs(k - prev.k) < 1e-4) return prev;
    const ratio = k / prev.k;
    return { k, tx: mx - ox - (mx - ox - prev.tx) * ratio, ty: my - oy - (my - oy - prev.ty) * ratio };
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((prev) => changeZoom(prev, Math.exp(-e.deltaY * 0.0018), e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ox, oy]);

  const allFeatures: { feature: GeoFeature; layer: MapLayer | null }[] = [
    ...(showBasemap ? (features ?? []).map((feature) => ({ feature, layer: null })) : []),
    ...layers.flatMap((layer) => layer.features.map((feature) => ({ feature, layer }))),
  ];
  const polygons = allFeatures.filter((entry) => !isLineFeature(entry.feature));
  const polylines = allFeatures.filter((entry) => isLineFeature(entry.feature));
  const featurePath = (f: GeoFeature) =>
    featureRings(f)
      .map((ring) => ring.map((c, i) => `${i === 0 ? 'M' : 'L'}${SX(c[0]).toFixed(1)},${SY(c[1]).toFixed(1)}`).join(' ') + 'Z')
      .join(' ');
  const linePath = (f: GeoFeature) =>
    featureLines(f)
      .map((path) => path.map((c, i) => `${i === 0 ? 'M' : 'L'}${SX(c[0]).toFixed(1)},${SY(c[1]).toFixed(1)}`).join(' '))
      .join(' ');

  const span = Math.max(L1 - L0, A1 - A0);
  const step = span > 120 ? 30 : span > 50 ? 10 : span > 15 ? 5 : 1;
  const lonTicks: number[] = [];
  for (let v = Math.ceil(L0 / step) * step; v <= L1; v += step) lonTicks.push(v);
  const latTicks: number[] = [];
  for (let v = Math.ceil(A0 / step) * step; v <= A1; v += step) latTicks.push(v);

  const values = groups.map((g) => g.value);
  const [vMin, vMax] = extent(values);
  const radius = (v: number) => {
    if (!sizeName) return 4.5;
    const t = (v - vMin) / (vMax - vMin || 1);
    return 3.5 + Math.sqrt(Math.max(0, Math.min(1, t))) * 14;
  };

  const offsets = new Map<Group, [number, number]>();
  {
    const byLoc = new Map<string, Group[]>();
    for (const g of groups) {
      const k = `${g.lat}|${g.lon}`;
      if (!byLoc.has(k)) byLoc.set(k, []);
      byLoc.get(k)!.push(g);
    }
    byLoc.forEach((list) => {
      if (list.length <= 1) return;
      const ring = Math.min(26, 8 + list.length * 4);
      list.forEach((g, i) => {
        const a = (Math.PI * 2 * i) / list.length - Math.PI / 2;
        offsets.set(g, [Math.cos(a) * ring, Math.sin(a) * ring]);
      });
    });
  }

  const heatCells: { x: number; y: number; fill: string; opacity: number }[] = [];
  if (heat) {
    const CELL = 7;
    const cols = Math.ceil(pw / CELL) + 1;
    const rowsN = Math.ceil(ph / CELL) + 1;
    const density = new Float32Array(cols * rowsN);
    const sigma = 26;
    const reach = sigma * 2.8;
    for (const g of groups) {
      const px = SX(g.lon) - margins.l;
      const py = SY(g.lat) - margins.t;
      if (px < -reach || py < -reach || px > pw + reach || py > ph + reach) continue;
      const weight = Math.max(1, g.count);
      const i0 = Math.max(0, Math.floor((px - reach) / CELL));
      const i1 = Math.min(cols - 1, Math.ceil((px + reach) / CELL));
      const j0 = Math.max(0, Math.floor((py - reach) / CELL));
      const j1 = Math.min(rowsN - 1, Math.ceil((py + reach) / CELL));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = i * CELL - px;
          const dy = j * CELL - py;
          density[j * cols + i] += weight * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
        }
      }
    }
    let peak = 0;
    for (let i = 0; i < density.length; i++) if (density[i] > peak) peak = density[i];
    if (peak > 0) {
      for (let j = 0; j < rowsN; j++) {
        for (let i = 0; i < cols; i++) {
          const t = density[j * cols + i] / peak;
          if (t < 0.035) continue;
          heatCells.push({
            x: margins.l + i * CELL - CELL / 2,
            y: margins.t + j * CELL - CELL / 2,
            fill: heatRamp(t),
            opacity: Math.min(0.9, 0.05 + Math.pow(t, 0.55) * 0.85),
          });
        }
      }
    }
  }

  if (!latName || !lonName) return <Hint text="Pick a latitude column (X) and a longitude column (Y)." />;

  return (
    <ChartWrap
      legend={
        heat ? (
          <GradientLegend label="Density" min={0} max={maxCount} colors={HEAT_COLORS} />
        ) : choropleth ? (
          <GradientLegend label={sizeName ?? 'Rows'} min={regionMin} max={regionMax} colors={CONTINUOUS_COLORS} />
        ) : colorIsNumeric ? (
          <GradientLegend label={colorName!} min={colorMin} max={colorMax} colors={CONTINUOUS_COLORS} />
        ) : (
          <Legend items={legend} />
        )
      }
    >
      <svg
        ref={svgRef}
        width={width}
        height={height}
        className="chart-svg map-svg"
        style={{ touchAction: 'none' }}
        onMouseDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
          pannedRef.current = false;
        }}
        onMouseMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) < 4) return;
          pannedRef.current = true;
          setView((v) => {
            const limX = Math.max(0, (pw * (v.k - 1)) / 2);
            const limY = Math.max(0, (ph * (v.k - 1)) / 2);
            return { ...v, tx: clamp(d.tx + dx, -limX, limX), ty: clamp(d.ty + dy, -limY, limY) };
          });
        }}
        onMouseUp={() => {
          dragRef.current = null;
        }}
        onMouseLeave={() => {
          dragRef.current = null;
        }}
        onDoubleClick={() => setView({ k: 1, tx: 0, ty: 0 })}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={margins.l} y={margins.t} width={pw} height={ph} />
          </clipPath>
          <filter id={heatId} x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#eaf3f6" stroke="#d5dee4" />
        <g clipPath={`url(#${clipId})`}>
          {polygons.map(({ feature: f, layer }, i) => {
            const region = choropleth ? regions.get(regionKey(f.properties.name ?? '')) : undefined;
            const label = f.properties.name || 'feature';
            return (
              <path
                key={`${layer?.id ?? 'basemap'}-${label}-${i}`}
                d={featurePath(f)}
                fill={region ? regionColor(region.value) : layer ? layer.color : '#f6f8f9'}
                fillOpacity={region ? 1 : layer ? layer.opacity : 1}
                fillRule="evenodd"
                stroke={layer ? layer.stroke : '#cdd8de'}
                strokeWidth={0.9 / Math.sqrt(view.k)}
                strokeLinejoin="round"
                style={{ cursor: region ? 'pointer' : undefined }}
                {...(region
                  ? markProps(`${label} · ${sizeName ? `${agg}(${sizeName})` : 'rows'}: ${fmt(region.value, { compact: true })}`, (additive) => onMark(region.ids, additive))
                  : {})}
              >
                <title>
                  {region
                    ? `${label}${layer ? ` · ${layer.name}` : ''} · ${sizeName ? `${agg}(${sizeName})` : 'rows'}: ${fmt(region.value, { compact: true })} · ${region.ids.length} row${region.ids.length === 1 ? '' : 's'}`
                    : `${layer ? `${layer.name} · ` : ''}${label} · no data`}
                </title>
              </path>
            );
          })}

          {polylines.map(({ feature: f, layer }, i) => {
            const label = f.properties.name || `line ${i + 1}`;
            return (
              <path
                key={`${layer?.id ?? 'line'}-${label}-${i}`}
                d={linePath(f)}
                fill="none"
                stroke={layer ? layer.stroke : '#cdd8de'}
                strokeOpacity={layer ? Math.max(0.35, layer.opacity) : 1}
                strokeWidth={Math.max(1.1, 2.1 / Math.sqrt(view.k))}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              >
                <title>{`${layer ? `${layer.name} · ` : ''}${label} · line`}</title>
              </path>
            );
          })}

          {heatCells.length > 0 && (
            <g filter={heat ? `url(#${heatId})` : undefined}>
              {heatCells.map((cell, i) => (
                <rect key={`h${i}`} x={cell.x} y={cell.y} width={8} height={8} fill={cell.fill} opacity={cell.opacity} pointerEvents="none" />
              ))}
            </g>
          )}

          {!choropleth && groups.map((g, i) => {
            const isMarked = g.ids.some((id) => marked.has(id));
            const r = heat ? 1.6 : radius(g.value);
            const off = heat ? [0, 0] : offsets.get(g) ?? [0, 0];
            return (
              <circle
                key={`g${i}`}
                cx={SX(g.lon) + off[0]}
                cy={SY(g.lat) + off[1]}
                r={isMarked ? r + 1.2 : r}
                fill={heat ? '#4a1b12' : colorFor(g)}
                fillOpacity={heat ? (isMarked ? 0.9 : 0.28) : marked.size && !isMarked ? 0.26 : 0.66}
                stroke={heat ? 'none' : isMarked ? '#1c2430' : '#ffffff'}
                strokeWidth={heat ? 0 : isMarked ? 1.8 : 0.9}
                style={{ cursor: 'pointer' }}
                {...markProps(`${g.c || `${g.lat.toFixed(2)}, ${g.lon.toFixed(2)}`} · ${g.count} rows`, (additive) => onMark(g.ids, additive))}
                onClick={(e) => {
                  e.stopPropagation();
                  if (pannedRef.current) return;
                  onMark(g.ids, e.shiftKey || e.ctrlKey || e.metaKey);
                }}
              >
                <title>{`${g.lat.toFixed(2)}, ${g.lon.toFixed(2)} · ${g.count} row${g.count === 1 ? '' : 's'}${sizeName ? `\n${agg}(${sizeName}): ${fmt(g.value)}` : ''}${colorName ? `\n${colorName}: ${g.c}` : ''}`}</title>
              </circle>
            );
          })}
        </g>

        {lonTicks.map((v, i) => {
          const x = SX(v);
          if (x < margins.l || x > margins.l + pw || (lonTicks.length > 6 && i % 2 !== 0)) return null;
          return (
            <text key={`lonl${v}`} x={x} y={height - 7} textAnchor="middle" fontSize={8.5} fill="#7a838f">
              {`${Math.abs(v)}°${v < 0 ? 'W' : 'E'}`}
            </text>
          );
        })}
        {latTicks.map((v) => {
          const y = SY(v);
          if (y < margins.t || y > margins.t + ph) return null;
          return (
            <text key={`latl${v}`} x={margins.l + 4} y={y - 3} textAnchor="start" fontSize={8.5} fill="#8a939d">
              {`${Math.abs(v)}°${v < 0 ? 'S' : 'N'}`}
            </text>
          );
        })}

        <text x={margins.l + 6} y={margins.t - 5} fontSize={8.5} fill="#8a939d" textAnchor="start">
          {choropleth
            ? features === null && showBasemap
              ? 'Loading basemap…'
              : `Choropleth: ${layers.length ? layers.map((layer) => layer.name).join(', ') : isUS ? 'US states' : 'world countries'} · ${regions.size} regions matched · ×${view.k.toFixed(1)}`
            : features === null && showBasemap && !layers.length
              ? 'Loading basemap…'
              : `${layers.length ? `Layers: ${layers.map((layer) => layer.name).join(', ')}` : `Basemap: ${isUS ? 'US states' : 'world countries'}`} · ${groups.length} locations · ×${view.k.toFixed(1)}`}
        </text>

        {!data.length && !choropleth && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2} textAnchor="middle" fontSize={11} fill="#7a838f">
            No located rows match the filters
          </text>
        )}
        {!allFeatures.length && !data.length && (
          <text x={margins.l + pw / 2} y={margins.t + ph / 2 + 16} textAnchor="middle" fontSize={11} fill="#7a838f">
            No visible map layers
          </text>
        )}
      </svg>

      <div className="map-controls">
        <button onClick={() => setView((v) => changeZoom(v, 1.5, ox, oy))} title="Zoom in">＋</button>
        <button onClick={() => setView((v) => changeZoom(v, 1 / 1.5, ox, oy))} title="Zoom out">−</button>
        <button onClick={() => setView({ k: 1, tx: 0, ty: 0 })} title="Reset view">⟲</button>
      </div>

      <div className="map-hint">scroll to zoom · drag to pan</div>
    </ChartWrap>
  );
}

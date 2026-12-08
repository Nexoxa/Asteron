import type { Column, Row } from './types';
import { featureLines, isLineFeature, type MapLayer } from './geo';
import { haversineKm } from './spatial';

/**
 * Industrial asset geography: well, facility, distribution-centre and store
 * point tables, plus pipeline line layers.
 *
 * Sites, demand points and pipeline corridors use the same local WGS84 rows as
 * the spatial workspace. Distances are great-circle kilometres and corridor
 * proximity is a point-to-segment distance in a local equirectangular
 * projection; routed road or pipeline travel distances remain an
 * integration-backed prerequisite. No row or geometry leaves the workspace.
 */

export type IndustrialAsset = {
  id: number;
  asset: string;
  type: string;
  status: string;
  lat: number;
  lon: number;
  value: number | null;
  lastSeen: string | null;
};

export type AssetExtraction = {
  assets: IndustrialAsset[];
  skipped: number;
  undated: number;
};

export type IndustrialColumnGuess = {
  asset: string;
  type: string;
  status: string;
  date: string;
  measure: string;
};

export type IndustrialColumns = {
  asset?: string;
  type?: string;
  status?: string;
  date?: string;
  measure?: string;
};

const norm = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

const COORDINATE_NAMES = new Set(['lat', 'latitude', 'lon', 'lng', 'long', 'longitude', 'xcoord', 'ycoord']);

function bestColumn(columns: Column[], patterns: RegExp[], type?: Column['type']): string {
  const candidates = columns
    .filter((column) => !type || column.type === type)
    .filter((column) => !COORDINATE_NAMES.has(norm(column.name)))
    .map((column) => ({
      name: column.name,
      rank: patterns.findIndex((pattern) => pattern.test(norm(column.name))),
    }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return candidates[0]?.name ?? '';
}

/** Guesses the asset, type, status, date and measure columns an asset table uses. */
export function findIndustrialColumns(columns: Column[]): IndustrialColumnGuess {
  return {
    asset: bestColumn(columns, [
      /^(asset|well|site|facility|store|equipment|unit|dc|plant|depot)$/,
      /(asset|well|facility|store|equipment)id$/,
      /^(id|name)$/,
    ]),
    type: bestColumn(columns, [
      /^(assettype|type|category|class|kind|role|segment|formation|basin|zone)$/,
      /(assettype|equipmenttype|sitetype|facilitytype)$/,
      /(type)$/,
    ]),
    status: bestColumn(columns, [
      /^status$/,
      /^(state|phase|condition|stage)$/,
      /(status|state|condition)$/,
    ]),
    date: bestColumn(
      columns,
      [
        /(last)(delivery|service|visit|inspection|seen|activity|update|spud)/,
        /^(spuddate|lastseen|lastdelivery|lastservice|lastinspection|asof)$/,
        /(date|seen|delivery|inspection|updated)$/,
      ],
      'date'
    ),
    measure: bestColumn(
      columns,
      [
        /(gas|oil|production|volume|throughput|demand|flow|capacity)/,
        /(revenue|sales|value|profit|units|quantity)/,
      ],
      'number'
    ),
  };
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Keeps an ISO date prefix, rejecting values a Date cannot read. */
function toDateText(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return Number.isFinite(Date.parse(`${text}T00:00:00Z`)) ? text : null;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

/** Reads asset rows with valid WGS84 coordinates and their industrial attributes. */
export function extractIndustrialAssets(
  rows: Row[],
  latColumn: string,
  lonColumn: string,
  columns: IndustrialColumns
): AssetExtraction {
  const assets: IndustrialAsset[] = [];
  let skipped = 0;
  let undated = 0;
  if (!latColumn || !lonColumn || latColumn === lonColumn) return { assets, skipped: rows.length, undated };
  rows.forEach((row, index) => {
    const lat = toNumber(row[latColumn]);
    const lon = toNumber(row[lonColumn]);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      skipped++;
      return;
    }
    const rawId = toNumber(row.__id);
    const lastSeen = columns.date ? toDateText(row[columns.date]) : null;
    if (!lastSeen) undated++;
    assets.push({
      id: rawId === null ? index : rawId,
      asset: (columns.asset && text(row[columns.asset])) || `Row ${rawId === null ? index : rawId}`,
      type: (columns.type && text(row[columns.type])) || 'All assets',
      status: (columns.status && text(row[columns.status])) || '—',
      lat,
      lon,
      value: columns.measure ? toNumber(row[columns.measure]) : null,
      lastSeen,
    });
  });
  return { assets, skipped, undated };
}

export function assetTypeCounts(assets: IndustrialAsset[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const asset of assets) counts.set(asset.type, (counts.get(asset.type) ?? 0) + 1);
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export type CoverageAssignment = {
  id: number;
  asset: string;
  siteId: number;
  siteName: string;
  distanceKm: number;
};

export type SiteLoad = {
  siteId: number;
  siteName: string;
  type: string;
  lat: number;
  lon: number;
  assigned: number;
  covered: number;
  meanKm: number | null;
  valueSum: number | null;
};

export type CoverageResult = {
  sites: SiteLoad[];
  assignments: CoverageAssignment[];
  covered: number;
  uncovered: number;
  coverageShare: number;
  meanKm: number | null;
  medianKm: number | null;
  p90Km: number | null;
  farthest: CoverageAssignment[];
  coverageKm: number;
};

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function quantile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

/**
 * Assigns every demand row to its nearest site and reports how much of the
 * demand sits inside the coverage radius.
 */
export function siteCoverage(
  demand: IndustrialAsset[],
  sites: IndustrialAsset[],
  coverageKm: number
): CoverageResult {
  const radius = Number.isFinite(coverageKm) ? Math.max(0, coverageKm) : 0;
  if (!sites.length) {
    return {
      sites: [],
      assignments: [],
      covered: 0,
      uncovered: demand.length,
      coverageShare: 0,
      meanKm: null,
      medianKm: null,
      p90Km: null,
      farthest: [],
      coverageKm: radius,
    };
  }
  const loads = new Map<number, SiteLoad>(
    sites.map((site) => [
      site.id,
      {
        siteId: site.id,
        siteName: site.asset,
        type: site.type,
        lat: site.lat,
        lon: site.lon,
        assigned: 0,
        covered: 0,
        meanKm: null,
        valueSum: null,
      },
    ])
  );
  const distances = new Map<number, number[]>();
  const values = new Map<number, number>();
  const assignments: CoverageAssignment[] = [];
  for (const point of demand) {
    let best: { site: IndustrialAsset; distanceKm: number } | null = null;
    for (const site of sites) {
      const distanceKm = haversineKm(point.lat, point.lon, site.lat, site.lon);
      if (!best || distanceKm < best.distanceKm || (distanceKm === best.distanceKm && site.id < best.site.id)) {
        best = { site, distanceKm };
      }
    }
    if (!best) continue;
    assignments.push({
      id: point.id,
      asset: point.asset,
      siteId: best.site.id,
      siteName: best.site.asset,
      distanceKm: best.distanceKm,
    });
    const load = loads.get(best.site.id);
    if (load) {
      load.assigned++;
      if (best.distanceKm <= radius) load.covered++;
      if (point.value !== null) load.valueSum = (load.valueSum ?? 0) + point.value;
    }
    const list = distances.get(best.site.id) ?? [];
    list.push(best.distanceKm);
    distances.set(best.site.id, list);
    if (point.value !== null) values.set(best.site.id, (values.get(best.site.id) ?? 0) + point.value);
  }
  loads.forEach((load, siteId) => {
    load.meanKm = mean(distances.get(siteId) ?? []);
  });
  const sorted = assignments.map((entry) => entry.distanceKm).sort((a, b) => a - b);
  const covered = assignments.filter((entry) => entry.distanceKm <= radius).length;
  return {
    sites: Array.from(loads.values()).sort((a, b) => b.assigned - a.assigned || a.siteName.localeCompare(b.siteName)),
    assignments,
    covered,
    uncovered: demand.length - covered,
    coverageShare: demand.length ? covered / demand.length : 0,
    meanKm: mean(sorted),
    medianKm: quantile(sorted, 0.5),
    p90Km: quantile(sorted, 0.9),
    farthest: assignments
      .filter((entry) => entry.distanceKm > radius)
      .sort((a, b) => b.distanceKm - a.distanceKm)
      .slice(0, 8),
    coverageKm: radius,
  };
}

export type AssetAge = {
  id: number;
  asset: string;
  type: string;
  status: string;
  lastSeen: string;
  ageDays: number;
};

export type MonitoringResult = {
  dated: AssetAge[];
  undated: number;
  staleDays: number;
  stale: AssetAge[];
  fresh: number;
  medianAgeDays: number | null;
  oldest: AssetAge[];
};

/** Ages each asset from its last activity date against one reference day. */
export function monitorAssets(
  assets: IndustrialAsset[],
  asOf: string,
  staleDays: number
): MonitoringResult {
  const reference = Date.parse(`${toDateText(asOf) ?? ''}T00:00:00Z`);
  const threshold = Number.isFinite(staleDays) ? Math.max(0, Math.round(staleDays)) : 30;
  const dated: AssetAge[] = [];
  let undated = 0;
  if (!Number.isFinite(reference)) {
    return { dated, undated: assets.length, staleDays: threshold, stale: [], fresh: 0, medianAgeDays: null, oldest: [] };
  }
  for (const asset of assets) {
    if (!asset.lastSeen) {
      undated++;
      continue;
    }
    const seen = Date.parse(`${asset.lastSeen}T00:00:00Z`);
    if (!Number.isFinite(seen)) {
      undated++;
      continue;
    }
    const ageDays = Math.max(0, Math.floor((reference - seen) / 86_400_000));
    dated.push({
      id: asset.id,
      asset: asset.asset,
      type: asset.type,
      status: asset.status,
      lastSeen: asset.lastSeen,
      ageDays,
    });
  }
  const stale = dated.filter((entry) => entry.ageDays > threshold).sort((a, b) => b.ageDays - a.ageDays || a.id - b.id);
  const ages = dated.map((entry) => entry.ageDays).sort((a, b) => a - b);
  return {
    dated,
    undated,
    staleDays: threshold,
    stale,
    fresh: dated.length - stale.length,
    medianAgeDays: quantile(ages, 0.5),
    oldest: [...dated].sort((a, b) => b.ageDays - a.ageDays || a.id - b.id).slice(0, 8),
  };
}

export type PipelineSegment = {
  id: string;
  layerId: string;
  layerName: string;
  name: string;
  lengthKm: number;
  coordinates: number[][];
};

export type PipelineNetwork = {
  segments: PipelineSegment[];
  totalKm: number;
  layers: { layerId: string; layerName: string; segments: number; lengthKm: number }[];
};

/** Reads visible line layers as pipeline segments with great-circle lengths. */
export function pipelineNetwork(layers: MapLayer[]): PipelineNetwork {
  const segments: PipelineSegment[] = [];
  for (const layer of layers) {
    if (!layer.visible || layer.kind !== 'feature') continue;
    layer.features.forEach((feature, featureIndex) => {
      if (!isLineFeature(feature)) return;
      featureLines(feature).forEach((path, pathIndex) => {
        if (path.length < 2) return;
        let lengthKm = 0;
        for (let index = 1; index < path.length; index++) {
          lengthKm += haversineKm(path[index - 1][1], path[index - 1][0], path[index][1], path[index][0]);
        }
        segments.push({
          id: `${layer.id}:${featureIndex}:${pathIndex}`,
          layerId: layer.id,
          layerName: layer.name,
          name: text(feature.properties.name) || `Line ${featureIndex + 1}${pathIndex ? ` (${pathIndex + 1})` : ''}`,
          lengthKm,
          coordinates: path,
        });
      });
    });
  }
  const byLayer = new Map<string, { layerId: string; layerName: string; segments: number; lengthKm: number }>();
  for (const segment of segments) {
    const entry = byLayer.get(segment.layerId) ?? {
      layerId: segment.layerId,
      layerName: segment.layerName,
      segments: 0,
      lengthKm: 0,
    };
    entry.segments++;
    entry.lengthKm += segment.lengthKm;
    byLayer.set(segment.layerId, entry);
  }
  return {
    segments,
    totalKm: segments.reduce((total, segment) => total + segment.lengthKm, 0),
    layers: Array.from(byLayer.values()).sort((a, b) => b.lengthKm - a.lengthKm || a.layerName.localeCompare(b.layerName)),
  };
}

/** Shortest great-circle-free distance to a lon/lat path, using a local projection. */
export function pointToPathKm(lat: number, lon: number, path: number[][]): number {
  if (path.length < 2) return path.length ? haversineKm(lat, lon, path[0][1], path[0][0]) : Infinity;
  const kmPerLat = 110.574;
  const kmPerLon = 111.32 * Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  let best = Infinity;
  for (let index = 1; index < path.length; index++) {
    const [lonA, latA] = path[index - 1];
    const [lonB, latB] = path[index];
    if (![lonA, latA, lonB, latB].every(Number.isFinite)) continue;
    const ax = (lonA - lon) * kmPerLon;
    const ay = (latA - lat) * kmPerLat;
    const bx = (lonB - lon) * kmPerLon;
    const by = (latB - lat) * kmPerLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const distance = Math.sqrt(px * px + py * py);
    if (distance < best) best = distance;
  }
  return best;
}

export type CorridorMatch = {
  id: number;
  asset: string;
  type: string;
  distanceKm: number;
  segmentId: string;
  segmentName: string;
  layerName: string;
};

export type CorridorResult = {
  matches: CorridorMatch[];
  within: CorridorMatch[];
  outside: number;
  corridorKm: number;
  segments: {
    segmentId: string;
    segmentName: string;
    layerName: string;
    lengthKm: number;
    assets: number;
    valueSum: number | null;
  }[];
};

/**
 * Finds the nearest pipeline segment to every asset and counts the assets that
 * sit inside the corridor width. Each asset is assigned to one segment only.
 */
export function pipelineCorridor(
  assets: IndustrialAsset[],
  segments: PipelineSegment[],
  corridorKm: number
): CorridorResult {
  const width = Number.isFinite(corridorKm) ? Math.max(0, corridorKm) : 0;
  if (!segments.length) {
    return { matches: [], within: [], outside: assets.length, corridorKm: width, segments: [] };
  }
  const count = new Map<string, { assets: number; valueSum: number | null }>();
  const matches: CorridorMatch[] = [];
  for (const asset of assets) {
    let best: { segment: PipelineSegment; distanceKm: number } | null = null;
    for (const segment of segments) {
      const distanceKm = pointToPathKm(asset.lat, asset.lon, segment.coordinates);
      if (!best || distanceKm < best.distanceKm) best = { segment, distanceKm };
    }
    if (!best) continue;
    matches.push({
      id: asset.id,
      asset: asset.asset,
      type: asset.type,
      distanceKm: best.distanceKm,
      segmentId: best.segment.id,
      segmentName: best.segment.name,
      layerName: best.segment.layerName,
    });
    if (best.distanceKm > width) continue;
    const entry = count.get(best.segment.id) ?? { assets: 0, valueSum: null };
    entry.assets++;
    if (asset.value !== null) entry.valueSum = (entry.valueSum ?? 0) + asset.value;
    count.set(best.segment.id, entry);
  }
  const within = matches.filter((match) => match.distanceKm <= width);
  return {
    matches,
    within,
    outside: assets.length - within.length,
    corridorKm: width,
    segments: segments.map((segment) => ({
      segmentId: segment.id,
      segmentName: segment.name,
      layerName: segment.layerName,
      lengthKm: segment.lengthKm,
      assets: count.get(segment.id)?.assets ?? 0,
      valueSum: count.get(segment.id)?.valueSum ?? null,
    })),
  };
}

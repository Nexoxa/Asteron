import type { Row } from './types';
import type { EnergyColumns } from './energy';
import { haversineKm } from './spatial';

/**
 * 3D well spacing: latest wellhead per well, local surface projection,
 * pairwise surface/vertical/3D distances, nearest neighbours, a convex-hull
 * spacing envelope and acres per well.
 *
 * The 3D distance is a straight line from a wellhead at total depth to another.
 * It is not a minimum wellbore separation, because no directional survey is
 * supplied.
 */

export type SpacingWell = {
  well: string;
  facility: string;
  formation: string;
  lat: number;
  lon: number;
  depthFt: number;
  eastKm: number;
  northKm: number;
  depthKm: number;
};

export type SpacingPair = {
  a: string;
  b: string;
  surfaceKm: number;
  verticalM: number;
  distance3dKm: number;
  stacked: boolean;
};

export type SpacingNeighbor = {
  well: string;
  other: string;
  surfaceKm: number;
  verticalM: number;
  distance3dKm: number;
  stacked: boolean;
};

export type WellSpacing = {
  wells: SpacingWell[];
  pairs: SpacingPair[];
  neighbors: SpacingNeighbor[];
  meanNearestKm: number | null;
  medianNearestKm: number | null;
  closest: SpacingPair | null;
  stackedPairs: number;
  hullAreaKm2: number | null;
  acresPerWell: number | null;
  extentKm: { east: number; north: number } | null;
  depthRangeFt: { min: number; max: number } | null;
};

const FEET_TO_KM = 0.0003048;
const KM_PER_LAT = 110.574;
const KM_PER_LON = 111.32;
const KM2_TO_ACRES = 247.105;
const STACKED_KM = 0.05;

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function monthKey(value: unknown): string | null {
  const text = String(value ?? '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(text) ? text : null;
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Latest dated wellhead per well, with one local kilometre projection. */
export function spacingWells(rows: Row[], columns: EnergyColumns): SpacingWell[] {
  if (!columns.well || !columns.latitude || !columns.longitude || !columns.depth) return [];
  const latest = new Map<string, { month: string; lat: number; lon: number; depthFt: number; facility: string; formation: string }>();

  for (const row of rows) {
    const well = String(row[columns.well] ?? '').trim();
    if (!well) continue;
    const lat = toNumber(row[columns.latitude]);
    const lon = toNumber(row[columns.longitude]);
    const depthFt = toNumber(row[columns.depth]);
    if (lat === null || lon === null || depthFt === null) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180 || depthFt <= 0) continue;
    const month = columns.date ? monthKey(row[columns.date]) : null;
    if (columns.date && !month) continue;
    const current = latest.get(well);
    if (!current || (month !== null && month > current.month)) {
      latest.set(well, {
        month: month ?? '',
        lat,
        lon,
        depthFt,
        facility: columns.facility ? String(row[columns.facility] ?? '').trim() || '—' : '—',
        formation: columns.formation ? String(row[columns.formation] ?? '').trim() || '—' : '—',
      });
    }
  }

  const entries = Array.from(latest.entries());
  if (!entries.length) return [];
  const lat0 = entries.reduce((total, [, entry]) => total + entry.lat, 0) / entries.length;
  const lon0 = entries.reduce((total, [, entry]) => total + entry.lon, 0) / entries.length;
  const lonFactor = KM_PER_LON * Math.max(0.05, Math.cos((lat0 * Math.PI) / 180));

  return entries
    .map(([well, entry]) => ({
      well,
      facility: entry.facility,
      formation: entry.formation,
      lat: entry.lat,
      lon: entry.lon,
      depthFt: entry.depthFt,
      eastKm: (entry.lon - lon0) * lonFactor,
      northKm: (entry.lat - lat0) * KM_PER_LAT,
      depthKm: entry.depthFt * FEET_TO_KM,
    }))
    .sort((a, b) => a.well.localeCompare(b.well));
}

function cross(o: number[], a: number[], b: number[]): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/** Monotone-chain convex hull, returned counter-clockwise. */
function convexHull(points: number[][]): number[][] {
  if (points.length < 3) return points;
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: number[][] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: number[][] = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function hullArea(points: number[][]): number | null {
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  let twice = 0;
  for (let index = 0; index < hull.length; index++) {
    const next = hull[(index + 1) % hull.length];
    twice += hull[index][0] * next[1] - next[0] * hull[index][1];
  }
  const area = Math.abs(twice) / 2;
  return area > 1e-9 ? area : null;
}

/** Distances and spacing metrics for a selected set of wells. */
export function analyzeSpacing(wells: SpacingWell[]): WellSpacing {
  const sorted = [...wells].sort((a, b) => a.well.localeCompare(b.well));
  const centerEast = mean(sorted.map((well) => well.eastKm)) ?? 0;
  const centerNorth = mean(sorted.map((well) => well.northKm)) ?? 0;
  const local = sorted.map((well) => ({
    ...well,
    eastKm: well.eastKm - centerEast,
    northKm: well.northKm - centerNorth,
  }));
  const pairs: SpacingPair[] = [];
  for (let i = 0; i < local.length; i++) {
    for (let j = i + 1; j < local.length; j++) {
      const a = local[i];
      const b = local[j];
      const surfaceKm = haversineKm(a.lat, a.lon, b.lat, b.lon);
      const verticalM = Math.abs(a.depthFt - b.depthFt) * 0.3048;
      pairs.push({
        a: a.well,
        b: b.well,
        surfaceKm,
        verticalM,
        distance3dKm: Math.sqrt(surfaceKm ** 2 + (verticalM / 1000) ** 2),
        stacked: surfaceKm < STACKED_KM,
      });
    }
  }
  pairs.sort((a, b) => a.distance3dKm - b.distance3dKm || a.a.localeCompare(b.a) || a.b.localeCompare(b.b));

  const nearest = new Map<string, SpacingPair>();
  for (const pair of pairs) {
    for (const well of [pair.a, pair.b]) {
      const current = nearest.get(well);
      if (!current || pair.distance3dKm < current.distance3dKm) nearest.set(well, pair);
    }
  }
  const neighbors: SpacingNeighbor[] = local
    .map((well) => {
      const pair = nearest.get(well.well);
      if (!pair) return null;
      return {
        well: well.well,
        other: pair.a === well.well ? pair.b : pair.a,
        surfaceKm: pair.surfaceKm,
        verticalM: pair.verticalM,
        distance3dKm: pair.distance3dKm,
        stacked: pair.stacked,
      };
    })
    .filter((entry): entry is SpacingNeighbor => entry !== null)
    .sort((a, b) => a.distance3dKm - b.distance3dKm || a.well.localeCompare(b.well));

  const area = hullArea(local.map((well) => [well.eastKm, well.northKm]));
  const depths = local.map((well) => well.depthFt);
  const norths = local.map((well) => well.northKm);
  const easts = local.map((well) => well.eastKm);

  return {
    wells: local,
    pairs,
    neighbors,
    meanNearestKm: mean(neighbors.map((entry) => entry.distance3dKm)),
    medianNearestKm: median(neighbors.map((entry) => entry.distance3dKm)),
    closest: pairs[0] ?? null,
    stackedPairs: pairs.filter((pair) => pair.stacked).length,
    hullAreaKm2: area,
    acresPerWell: area !== null && local.length ? (area * KM2_TO_ACRES) / local.length : null,
    extentKm: local.length
      ? { east: Math.max(...easts) - Math.min(...easts), north: Math.max(...norths) - Math.min(...norths) }
      : null,
    depthRangeFt: depths.length ? { min: Math.min(...depths), max: Math.max(...depths) } : null,
  };
}

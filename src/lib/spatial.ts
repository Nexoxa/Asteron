import type { Column, Row } from './types';
import { isAreaFeature, type MapLayer } from './geo';
import { normalCdf } from './distribution';
import { chiSquareUpperTail } from './tests';

/**
 * Local spatial analytics for point datasets.
 *
 * Coordinates are WGS84 latitude/longitude. Distances use the haversine
 * formula, while local grids use an equirectangular projection around the
 * current centroid so cell edges stay close to square kilometres. Every
 * calculation is pure and local; no geometry or row is sent to a service.
 */

export type SpatialCoordinate = { lat: number; lon: number };

export type SpatialPoint = {
  id: number;
  lat: number;
  lon: number;
  value: number | null;
  category: string;
};

export type SpatialBounds = {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  widthKm: number;
  heightKm: number;
  areaKm2: number;
};

export type NearestPair = { a: number; b: number; distanceKm: number };

export type NearestSummary = {
  meanKm: number;
  medianKm: number;
  minKm: number;
  maxKm: number;
  closest: NearestPair | null;
};

export type SpatialPattern = 'clustered' | 'random' | 'dispersed' | 'insufficient';

export type SpatialSummary = {
  n: number;
  uniqueLocations: number;
  coincident: number;
  centroid: SpatialCoordinate;
  bounds: SpatialBounds;
  densityPer1000Km2: number | null;
  nearest: NearestSummary | null;
  expectedNearestKm: number | null;
  nearestNeighborIndex: number | null;
  pattern: SpatialPattern;
};

export type DistanceBand = {
  label: string;
  loKm: number;
  hiKm: number;
  count: number;
  share: number;
  meanValue: number | null;
  sumValue: number | null;
};

export type GridCell = {
  id: string;
  row: number;
  col: number;
  label: string;
  count: number;
  pointIds: number[];
  centroid: SpatialCoordinate;
  bounds: SpatialBounds;
  meanValue: number | null;
  sumValue: number | null;
  topCategory: string | null;
};

export type CategoryCount = { label: string; count: number };

export type Hotspot = {
  id: string;
  size: number;
  pointIds: number[];
  centroid: SpatialCoordinate;
  bounds: SpatialBounds;
  radiusKm: number;
  standardDistanceKm: number;
  meanValue: number | null;
  sumValue: number | null;
  categories: CategoryCount[];
};

export type HotspotResult = {
  clusters: Hotspot[];
  noise: number;
  radiusKm: number;
  minPoints: number;
};

export type SpatialGroup = {
  label: string;
  count: number;
  centroid: SpatialCoordinate;
  bounds: SpatialBounds;
  meanValue: number | null;
  meanNearestKm: number | null;
  standardDistanceKm: number;
  densityPer1000Km2: number | null;
};

export type QuadrantPattern = {
  counts: { label: string; count: number }[];
  chiSquare: number;
  df: number;
  pValue: number;
  significant: boolean;
  dominant: string;
};

export type MoranResult = {
  i: number;
  expected: number;
  z: number;
  pValue: number;
  k: number;
  n: number;
  pattern: 'clustered' | 'dispersed' | 'random';
};

export type LayerFeatureSummary = {
  id: string;
  layerId: string;
  layerName: string;
  featureName: string;
  count: number;
  pointIds: number[];
  centroid: SpatialCoordinate | null;
  meanValue: number | null;
  sumValue: number | null;
};

export type LayerPointSummary = {
  layerId: string;
  layerName: string;
  attribution?: string;
  featureCount: number;
  matched: number;
  unmatched: number;
  features: LayerFeatureSummary[];
};

export type NearestPoint = {
  id: number;
  distanceKm: number;
  point: SpatialPoint;
};

const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_DEGREE_LAT = 110.574;
const KM_PER_DEGREE_LON = 111.32;
const NOISE = -1;
const UNASSIGNED = -2;

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Great-circle distance in kilometres between two WGS84 coordinates. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRadians = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRadians;
  const dLon = (lon2 - lon1) * toRadians;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRadians) * Math.cos(lat2 * toRadians) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Compass bearing from the first coordinate to the second, in degrees. */
export function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRadians = Math.PI / 180;
  const toDegrees = 180 / Math.PI;
  const phi1 = lat1 * toRadians;
  const phi2 = lat2 * toRadians;
  const dLon = (lon2 - lon1) * toRadians;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * toDegrees) + 360) % 360;
}

/** Reads valid point rows and keeps their row id, measure and category. */
export function extractSpatialPoints(
  rows: Row[],
  latColumn: string,
  lonColumn: string,
  measureColumn?: string,
  categoryColumn?: string
): SpatialPoint[] {
  if (!latColumn || !lonColumn || latColumn === lonColumn) return [];
  const points: SpatialPoint[] = [];
  rows.forEach((row, index) => {
    const lat = toFiniteNumber(row[latColumn]);
    const lon = toFiniteNumber(row[lonColumn]);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return;
    const rawId = toFiniteNumber(row.__id);
    const category = categoryColumn ? String(row[categoryColumn] ?? '').trim() || 'Unspecified' : 'All points';
    points.push({
      id: rawId === null ? index : rawId,
      lat,
      lon,
      value: measureColumn ? toFiniteNumber(row[measureColumn]) : null,
      category,
    });
  });
  return points;
}

const LATITUDE_NAMES = new Set([
  'lat',
  'latitude',
  'ycoord',
  'ycoordinate',
  'latdeg',
  'latdd',
  'latwgs84',
  'latitudedeg',
  'latitudedegrees',
]);
const LONGITUDE_NAMES = new Set([
  'lon',
  'lng',
  'long',
  'longitude',
  'xcoord',
  'xcoordinate',
  'londeg',
  'londd',
  'lonwgs84',
  'longitudedeg',
  'longitudedegrees',
]);

function normalizedColumnName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function coordinateRank(name: string, kind: 'lat' | 'lon'): number {
  const normalized = normalizedColumnName(name);
  const exact = kind === 'lat' ? LATITUDE_NAMES : LONGITUDE_NAMES;
  if (exact.has(normalized)) return 0;
  const suffixes =
    kind === 'lat'
      ? ['latitude', 'latdeg', 'latdd', 'latwgs84', 'latitudedegrees']
      : ['longitude', 'londeg', 'londd', 'lonwgs84', 'longitudedegrees'];
  return suffixes.some((suffix) => normalized.endsWith(suffix)) ? 1 : 2;
}

/** Guesses latitude/longitude fields from common column names. */
export function findCoordinateColumns(columns: Column[]): { lat: string; lon: string } | null {
  const ranked = (kind: 'lat' | 'lon') =>
    columns
      .map((column) => ({ name: column.name, rank: coordinateRank(column.name, kind) }))
      .filter((entry) => entry.rank < 2)
      .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  const lat = ranked('lat')[0]?.name;
  const lon = ranked('lon').find((entry) => entry.name !== lat)?.name;
  return lat && lon ? { lat, lon } : null;
}

export function spatialBounds(points: SpatialPoint[]): SpatialBounds | null {
  if (!points.length) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const point of points) {
    if (point.lat < minLat) minLat = point.lat;
    if (point.lat > maxLat) maxLat = point.lat;
    if (point.lon < minLon) minLon = point.lon;
    if (point.lon > maxLon) maxLon = point.lon;
  }
  const midLat = (minLat + maxLat) / 2;
  const widthKm = haversineKm(midLat, minLon, midLat, maxLon);
  const heightKm = haversineKm(minLat, minLon, maxLat, minLon);
  return {
    minLat,
    maxLat,
    minLon,
    maxLon,
    widthKm,
    heightKm,
    areaKm2: Math.max(0, widthKm * heightKm),
  };
}

export function centroid(points: SpatialPoint[]): SpatialCoordinate | null {
  const lat = mean(points.map((point) => point.lat));
  const lon = mean(points.map((point) => point.lon));
  return lat === null || lon === null ? null : { lat, lon };
}

/** Points within a radius of a centre, inclusive. */
export function filterByRadius(
  points: SpatialPoint[],
  center: SpatialCoordinate,
  radiusKm: number
): SpatialPoint[] {
  if (!Number.isFinite(radiusKm) || radiusKm < 0) return [];
  return points.filter((point) => haversineKm(center.lat, center.lon, point.lat, point.lon) <= radiusKm);
}

/** Points inside a latitude/longitude rectangle. */
export function filterByBounds(points: SpatialPoint[], bounds: SpatialBounds): SpatialPoint[] {
  return points.filter(
    (point) =>
      point.lat >= bounds.minLat &&
      point.lat <= bounds.maxLat &&
      point.lon >= bounds.minLon &&
      point.lon <= bounds.maxLon
  );
}

function nearestTable(points: SpatialPoint[]): { distances: number[]; nearest: number[] } {
  const distances = new Array<number>(points.length).fill(Infinity);
  const nearest = new Array<number>(points.length).fill(-1);
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      const distance = haversineKm(points[a].lat, points[a].lon, points[b].lat, points[b].lon);
      if (distance < distances[a]) {
        distances[a] = distance;
        nearest[a] = b;
      }
      if (distance < distances[b]) {
        distances[b] = distance;
        nearest[b] = a;
      }
    }
  }
  return { distances, nearest };
}

export function nearestSummary(points: SpatialPoint[]): NearestSummary | null {
  if (points.length < 2) return null;
  const { distances } = nearestTable(points);
  let closest: NearestPair | null = null;
  distances.forEach((distance, index) => {
    if (!closest || distance < closest.distanceKm) {
      const other = points.findIndex(
        (point, otherIndex) =>
          otherIndex !== index &&
          Math.abs(haversineKm(point.lat, point.lon, points[index].lat, points[index].lon) - distance) < 1e-9
      );
      if (other >= 0) closest = { a: points[index].id, b: points[other].id, distanceKm: distance };
    }
  });
  return {
    meanKm: mean(distances) ?? 0,
    medianKm: median(distances) ?? 0,
    minKm: Math.min(...distances),
    maxKm: Math.max(...distances),
    closest,
  };
}

export function spatialSummary(points: SpatialPoint[]): SpatialSummary | null {
  if (!points.length) return null;
  const center = centroid(points);
  const bounds = spatialBounds(points);
  if (!center || !bounds) return null;
  const uniquePoints = Array.from(
    new Map(points.map((point) => [`${point.lat.toFixed(7)}|${point.lon.toFixed(7)}`, point])).values()
  );
  const nearest = nearestSummary(uniquePoints);
  const locations = uniquePoints.length;
  const density = bounds.areaKm2 > 0 ? uniquePoints.length / bounds.areaKm2 : null;
  const expectedNearestKm = density && density > 0 ? 0.5 / Math.sqrt(density) : null;
  const nearestNeighborIndex =
    nearest && expectedNearestKm && expectedNearestKm > 0 ? nearest.meanKm / expectedNearestKm : null;
  const pattern: SpatialPattern =
    nearestNeighborIndex === null
      ? 'insufficient'
      : nearestNeighborIndex < 0.9
        ? 'clustered'
        : nearestNeighborIndex > 1.1
          ? 'dispersed'
          : 'random';
  return {
    n: points.length,
    uniqueLocations: locations,
    coincident: points.length - locations,
    centroid: center,
    bounds,
    densityPer1000Km2: density === null ? null : density * 1000,
    nearest,
    expectedNearestKm,
    nearestNeighborIndex,
    pattern,
  };
}

/** Ring counts around a centre; the final band extends to infinity. */
export function distanceBands(
  points: SpatialPoint[],
  center: SpatialCoordinate,
  edges: number[] = [10, 25, 50, 100, 250]
): DistanceBand[] {
  const cuts = Array.from(new Set(edges.filter((edge) => Number.isFinite(edge) && edge > 0))).sort(
    (a, b) => a - b
  );
  const bands = [...cuts.map((high, index) => ({ lo: index === 0 ? 0 : cuts[index - 1], hi: high })), { lo: cuts[cuts.length - 1] ?? 0, hi: Infinity }];
  return bands.map((band, index) => {
    const inBand = points.filter((point) => {
      const distance = haversineKm(center.lat, center.lon, point.lat, point.lon);
      return distance > band.lo || index === 0 ? distance <= band.hi : distance > band.lo && distance <= band.hi;
    });
    const values = inBand.map((point) => point.value).filter((value): value is number => value !== null);
    const label =
      band.hi === Infinity
        ? `> ${band.lo.toLocaleString('en-US')} km`
        : `${band.lo.toLocaleString('en-US')}–${band.hi.toLocaleString('en-US')} km`;
    return {
      label,
      loKm: band.lo,
      hiKm: band.hi,
      count: inBand.length,
      share: points.length ? inBand.length / points.length : 0,
      meanValue: mean(values),
      sumValue: values.length ? values.reduce((total, value) => total + value, 0) : null,
    };
  });
}

function localProjection(point: SpatialPoint, origin: SpatialCoordinate): { x: number; y: number } {
  const lonScale = KM_PER_DEGREE_LON * Math.max(0.05, Math.cos((origin.lat * Math.PI) / 180));
  return {
    x: (point.lon - origin.lon) * lonScale,
    y: (point.lat - origin.lat) * KM_PER_DEGREE_LAT,
  };
}

/** Aggregates points into square kilometre cells anchored on the centroid. */
export function gridCells(points: SpatialPoint[], requestedCellKm: number): GridCell[] {
  const center = centroid(points);
  if (!center) return [];
  const cellKm = Number.isFinite(requestedCellKm) ? Math.max(0.01, requestedCellKm) : 1;
  const buckets = new Map<string, SpatialPoint[]>();
  for (const point of points) {
    const projected = localProjection(point, center);
    const row = Math.floor(projected.y / cellKm);
    const col = Math.floor(projected.x / cellKm);
    const id = `${row}:${col}`;
    const bucket = buckets.get(id);
    if (bucket) bucket.push(point);
    else buckets.set(id, [point]);
  }
  const cells: GridCell[] = [];
  for (const [id, bucket] of buckets) {
    const [row, col] = id.split(':').map(Number);
    const cellCenter = centroid(bucket);
    const bounds = spatialBounds(bucket);
    if (!cellCenter || !bounds) continue;
    const values = bucket.map((point) => point.value).filter((value): value is number => value !== null);
    const categories = new Map<string, number>();
    bucket.forEach((point) => categories.set(point.category, (categories.get(point.category) ?? 0) + 1));
    const topCategory = Array.from(categories.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    cells.push({
      id,
      row,
      col,
      label: `R${row} C${col}`,
      count: bucket.length,
      pointIds: bucket.map((point) => point.id),
      centroid: cellCenter,
      bounds,
      meanValue: mean(values),
      sumValue: values.length ? values.reduce((total, value) => total + value, 0) : null,
      topCategory,
    });
  }
  return cells.sort((a, b) => b.count - a.count || a.row - b.row || a.col - b.col);
}

/**
 * DBSCAN over haversine distance. A cluster needs minPoints neighbours
 * including its seed; unassigned dense borders join their first cluster and
 * sparse points are reported as noise.
 */
export function hotspotClusters(
  points: SpatialPoint[],
  requestedRadiusKm: number,
  requestedMinPoints = 4
): HotspotResult {
  const radiusKm = Number.isFinite(requestedRadiusKm) ? Math.max(0.001, requestedRadiusKm) : 1;
  const minPoints = Number.isFinite(requestedMinPoints) ? Math.max(2, Math.round(requestedMinPoints)) : 4;
  const assignments = new Array<number>(points.length).fill(UNASSIGNED);
  const visited = new Array<boolean>(points.length).fill(false);
  const cache = new Map<number, number[]>();
  const neighbors = (index: number): number[] => {
    const existing = cache.get(index);
    if (existing) return existing;
    const result: number[] = [];
    const a = points[index];
    for (let other = 0; other < points.length; other++) {
      const b = points[other];
      if (other === index || haversineKm(a.lat, a.lon, b.lat, b.lon) <= radiusKm) result.push(other);
    }
    cache.set(index, result);
    return result;
  };
  let clusterCount = 0;
  for (let seed = 0; seed < points.length; seed++) {
    if (visited[seed]) continue;
    visited[seed] = true;
    const seedNeighbors = neighbors(seed);
    if (seedNeighbors.length < minPoints) {
      assignments[seed] = NOISE;
      continue;
    }
    const clusterIndex = clusterCount++;
    assignments[seed] = clusterIndex;
    const queue = seedNeighbors.filter((index) => index !== seed);
    const queued = new Set<number>(seedNeighbors);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      if (!visited[current]) {
        visited[current] = true;
        const currentNeighbors = neighbors(current);
        if (currentNeighbors.length >= minPoints) {
          currentNeighbors.forEach((index) => {
            if (!queued.has(index)) {
              queued.add(index);
              queue.push(index);
            }
          });
        }
      }
      if (assignments[current] === UNASSIGNED || assignments[current] === NOISE) {
        assignments[current] = clusterIndex;
      }
    }
  }
  const clusters: Hotspot[] = [];
  for (let clusterIndex = 0; clusterIndex < clusterCount; clusterIndex++) {
    const members = points.filter((_, index) => assignments[index] === clusterIndex);
    const membersCenter = centroid(members);
    const bounds = spatialBounds(members);
    if (!membersCenter || !bounds) continue;
    const distances = members.map((point) =>
      haversineKm(membersCenter.lat, membersCenter.lon, point.lat, point.lon)
    );
    const values = members.map((point) => point.value).filter((value): value is number => value !== null);
    const categories = new Map<string, number>();
    members.forEach((point) => categories.set(point.category, (categories.get(point.category) ?? 0) + 1));
    clusters.push({
      id: `hotspot-${clusterIndex + 1}`,
      size: members.length,
      pointIds: members.map((point) => point.id),
      centroid: membersCenter,
      bounds,
      radiusKm: Math.max(...distances),
      standardDistanceKm: Math.sqrt(mean(distances.map((distance) => distance ** 2)) ?? 0),
      meanValue: mean(values),
      sumValue: values.length ? values.reduce((total, value) => total + value, 0) : null,
      categories: Array.from(categories.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, 3),
    });
  }
  return {
    clusters: clusters.sort((a, b) => b.size - a.size || a.id.localeCompare(b.id)),
    noise: assignments.filter((assignment) => assignment === NOISE).length,
    radiusKm,
    minPoints,
  };
}

/** Compares the spatial footprint of each category or group. */
export function compareSpatialGroups(points: SpatialPoint[], categoryColumn = ''): SpatialGroup[] {
  const groups = new Map<string, SpatialPoint[]>();
  for (const point of points) {
    const label = categoryColumn ? point.category : 'All points';
    const bucket = groups.get(label);
    if (bucket) bucket.push(point);
    else groups.set(label, [point]);
  }
  return Array.from(groups.entries())
    .map(([label, bucket]) => {
      const center = centroid(bucket);
      const bounds = spatialBounds(bucket);
      if (!center || !bounds) return null;
      const nearest = nearestSummary(bucket);
      const meanValue = mean(bucket.map((point) => point.value).filter((value): value is number => value !== null));
      const distances = bucket.map((point) => haversineKm(center.lat, center.lon, point.lat, point.lon));
      return {
        label,
        count: bucket.length,
        centroid: center,
        bounds,
        meanValue,
        meanNearestKm: nearest?.meanKm ?? null,
        standardDistanceKm: Math.sqrt(mean(distances.map((distance) => distance ** 2)) ?? 0),
        densityPer1000Km2: bounds.areaKm2 > 0 ? (bucket.length / bounds.areaKm2) * 1000 : null,
      };
    })
    .filter((group): group is SpatialGroup => group !== null)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function quadrantPattern(points: SpatialPoint[]): QuadrantPattern | null {
  const center = centroid(points);
  if (!center || points.length < 2) return null;
  const counts = { NE: 0, NW: 0, SW: 0, SE: 0 };
  for (const point of points) {
    const east = point.lon >= center.lon;
    const north = point.lat >= center.lat;
    if (east && north) counts.NE++;
    else if (!east && north) counts.NW++;
    else if (!east && !north) counts.SW++;
    else counts.SE++;
  }
  const expected = points.length / 4;
  const chiSquare = Object.values(counts).reduce((total, count) => total + (count - expected) ** 2 / expected, 0);
  const pValue = chiSquareUpperTail(chiSquare, 3);
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  return {
    counts: Object.entries(counts).map(([label, count]) => ({ label, count })),
    chiSquare,
    df: 3,
    pValue,
    significant: pValue < 0.05,
    dominant,
  };
}

/** Global Moran's I with row-standardized k-nearest-neighbour weights. */
export function moransI(points: SpatialPoint[], requestedK = 4): MoranResult | null {
  const valid = points.filter((point) => point.value !== null);
  const n = valid.length;
  if (n < 5) return null;
  const values = valid.map((point) => point.value as number);
  const valueMean = values.reduce((total, value) => total + value, 0) / n;
  const deviations = values.map((value) => value - valueMean);
  const denominator = deviations.reduce((total, value) => total + value * value, 0);
  if (denominator <= 1e-12) return null;
  const k = Math.max(1, Math.min(Math.floor(requestedK), n - 1));
  const weights: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (let i = 0; i < n; i++) {
    const nearest = valid
      .map((point, index) => ({ index, distance: haversineKm(valid[i].lat, valid[i].lon, point.lat, point.lon) }))
      .filter((entry) => entry.index !== i)
      .sort((a, b) => a.distance - b.distance || a.index - b.index)
      .slice(0, k);
    nearest.forEach((entry) => weights[i].set(entry.index, 1 / k));
  }
  const rowSums = weights.map((row) => Array.from(row.values()).reduce((total, weight) => total + weight, 0));
  const colSums = new Array<number>(n).fill(0);
  weights.forEach((row) => row.forEach((weight, column) => (colSums[column] += weight)));
  let numerator = 0;
  for (let i = 0; i < n; i++) {
    for (const [j, weight] of weights[i]) numerator += weight * deviations[i] * deviations[j];
  }
  const s0 = rowSums.reduce((total, value) => total + value, 0);
  const i = (n / s0) * (numerator / denominator);
  let s1 = 0;
  for (let row = 0; row < n; row++) {
    for (let column = 0; column < n; column++) {
      const forward = weights[row].get(column) ?? 0;
      const backward = weights[column].get(row) ?? 0;
      if (forward || backward) s1 += (forward + backward) ** 2;
    }
  }
  s1 *= 0.5;
  const s2 = rowSums.reduce((total, rowSum, index) => total + (rowSum + colSums[index]) ** 2, 0);
  const expected = -1 / (n - 1);
  const variance = ((n * n * s1 - n * s2 + 3 * s0 * s0) / ((n * n - 1) * s0 * s0)) - expected ** 2;
  const z = variance > 0 ? (i - expected) / Math.sqrt(variance) : 0;
  const pValue = 2 * (1 - normalCdf(Math.abs(z)));
  return {
    i,
    expected,
    z,
    pValue,
    k,
    n,
    pattern: pValue < 0.05 ? (i > expected ? 'clustered' : 'dispersed') : 'random',
  };
}

/** The nearest individual points to a chosen centre. */
export function nearestPoints(
  points: SpatialPoint[],
  center: SpatialCoordinate,
  limit = 8
): NearestPoint[] {
  return points
    .map((point) => ({
      id: point.id,
      distanceKm: haversineKm(center.lat, center.lon, point.lat, point.lon),
      point,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.id - b.id)
    .slice(0, Math.max(1, limit));
}

export function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
    const intersects = y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1;
    if (intersects) inside = !inside;
  }
  return inside;
}

function geometryContains(
  geometry: MapLayer['features'][number]['geometry'],
  lon: number,
  lat: number
): boolean {
  if (geometry.type === 'Polygon') {
    const [outer, ...holes] = geometry.coordinates;
    return Boolean(outer && pointInRing(lon, lat, outer) && !holes.some((hole) => pointInRing(lon, lat, hole)));
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((polygon) => {
      const [outer, ...holes] = polygon;
      return Boolean(outer && pointInRing(lon, lat, outer) && !holes.some((hole) => pointInRing(lon, lat, hole)));
    });
  }
  return false;
}

function geometryBounds(
  geometry: MapLayer['features'][number]['geometry']
): [number, number, number, number] {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const rings =
    geometry.type === 'Polygon'
      ? geometry.coordinates
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates.flat()
        : [];
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [minLon, maxLon, minLat, maxLat];
}

/**
 * Point-in-polygon summary for each visible vector feature layer. A point can
 * belong to overlapping features; each layer reports points outside its
 * polygons separately so incomplete coverage is visible.
 */
export function layerPointSummary(points: SpatialPoint[], layers: MapLayer[]): LayerPointSummary[] {
  return layers
    .filter((layer) => layer.visible && layer.kind === 'feature')
    .map((layer): LayerPointSummary | null => {
      // Only areas can contain a point; line layers feed the pipeline corridor instead.
      const areas = layer.features.filter(isAreaFeature);
      if (!areas.length) return null;
      const buckets = areas.map((feature, index) => {
        const bounds = geometryBounds(feature.geometry);
        return {
          feature,
          index,
          bounds,
          ids: [] as number[],
          values: [] as number[],
          points: [] as SpatialPoint[],
        };
      });
      let unmatched = 0;
      const matchedIds = new Set<number>();
      for (const point of points) {
        let matched = false;
        for (const bucket of buckets) {
          const [minLon, maxLon, minLat, maxLat] = bucket.bounds;
          if (!Number.isFinite(minLon) || point.lon < minLon || point.lon > maxLon || point.lat < minLat || point.lat > maxLat) {
            continue;
          }
          if (!geometryContains(bucket.feature.geometry, point.lon, point.lat)) continue;
          matched = true;
          matchedIds.add(point.id);
          bucket.ids.push(point.id);
          bucket.points.push(point);
          if (point.value !== null) bucket.values.push(point.value);
        }
        if (!matched) unmatched++;
      }
      const features: LayerFeatureSummary[] = buckets
        .filter((bucket) => bucket.ids.length > 0)
        .map((bucket) => ({
          id: `${layer.id}:${bucket.index}`,
          layerId: layer.id,
          layerName: layer.name,
          featureName:
            String(bucket.feature.properties?.name ?? '').trim() || `Feature ${bucket.index + 1}`,
          count: bucket.ids.length,
          pointIds: bucket.ids,
          centroid: centroid(bucket.points),
          meanValue: mean(bucket.values),
          sumValue: bucket.values.length
            ? bucket.values.reduce((total, value) => total + value, 0)
            : null,
        }))
        .sort((a, b) => b.count - a.count || a.featureName.localeCompare(b.featureName));
      return {
        layerId: layer.id,
        layerName: layer.name,
        attribution: layer.attribution,
        featureCount: areas.length,
        matched: matchedIds.size,
        unmatched,
        features,
      };
    })
    .filter((entry): entry is LayerPointSummary => entry !== null);
}

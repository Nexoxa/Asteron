export type GeoGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }
  | { type: 'LineString'; coordinates: number[][] }
  | { type: 'MultiLineString'; coordinates: number[][][] };

export type GeoFeature = {
  type: 'Feature';
  // Attribute-table fields travel with the shape, so the layer label, region
  // matching and details can use them; `name` is the one the map draws.
  properties: { name?: string; [field: string]: string | number | boolean | undefined };
  geometry: GeoGeometry;
};

export type GeoCollection = { type: 'FeatureCollection'; features: GeoFeature[] };

export type MapLayerKind = 'feature' | 'reference';

export type MapLayer = {
  id: string;
  name: string;
  kind: MapLayerKind;
  features: GeoFeature[];
  source?: string;
  attribution?: string;
  visible: boolean;
  color: string;
  stroke: string;
  opacity: number;
};

export type MapLayerOptions = {
  name: string;
  features: GeoFeature[];
  id?: string;
  kind?: MapLayerKind;
  source?: string;
  attribution?: string;
  visible?: boolean;
  color?: string;
  stroke?: string;
  opacity?: number;
};

export const DEFAULT_LAYER_COLOR = '#e9a3ba';
export const DEFAULT_LAYER_STROKE = '#c77f98';

function layerId(): string {
  return `layer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Builds a normalized vector layer, filling the style a map needs. */
export function createMapLayer(options: MapLayerOptions): MapLayer {
  const name = options.name.trim();
  if (!name) throw new Error('Give the map layer a name.');
  const opacity = Number(options.opacity);
  return {
    id: options.id?.trim() || layerId(),
    name: name.slice(0, 100),
    kind: options.kind === 'reference' ? 'reference' : 'feature',
    features: options.features,
    source: options.source?.slice(0, 80),
    attribution: options.attribution?.slice(0, 200),
    visible: options.visible !== false,
    color: options.color || DEFAULT_LAYER_COLOR,
    stroke: options.stroke || DEFAULT_LAYER_STROKE,
    opacity: Number.isFinite(opacity) ? Math.max(0.05, Math.min(1, opacity)) : 0.55,
  };
}

/** Reads a saved layer, including the single-layer mapLayer field from older analyses. */
export function normalizeMapLayer(value: unknown, index = 0): MapLayer | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const features = Array.isArray(entry.features)
    ? entry.features.filter(
        (feature): feature is GeoFeature =>
          Boolean(feature) &&
          typeof feature === 'object' &&
          !Array.isArray(feature) &&
          (feature as GeoFeature).type === 'Feature' &&
          isGeoGeometry((feature as GeoFeature).geometry)
      )
    : [];
  if (!features.length) return null;
  const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name : `Layer ${index + 1}`;
  try {
    return createMapLayer({
      id: typeof entry.id === 'string' ? entry.id : undefined,
      name,
      features,
      kind: entry.kind === 'reference' ? 'reference' : 'feature',
      source: typeof entry.source === 'string' ? entry.source : undefined,
      attribution: typeof entry.attribution === 'string' ? entry.attribution : undefined,
      visible: entry.visible !== false,
      color: typeof entry.color === 'string' ? entry.color : undefined,
      stroke: typeof entry.stroke === 'string' ? entry.stroke : undefined,
      opacity: typeof entry.opacity === 'number' ? entry.opacity : undefined,
    });
  } catch {
    return null;
  }
}

export function normalizeMapLayers(value: unknown): MapLayer[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry, index) => normalizeMapLayer(entry, index))
    .filter((entry): entry is MapLayer => entry !== null)
    .slice(0, 12);
}

export function visibleMapLayers(layers: MapLayer[]): MapLayer[] {
  return layers.filter((layer) => layer.visible && layer.features.length > 0);
}

/** Combined longitude/latitude extent of the visible vector layers. */
export function layerBounds(layers: MapLayer[]): [number, number, number, number] | null {
  let lon0 = Infinity;
  let lon1 = -Infinity;
  let lat0 = Infinity;
  let lat1 = -Infinity;
  for (const layer of visibleMapLayers(layers)) {
    for (const feature of layer.features) {
      for (const [lon, lat] of featureVertices(feature)) {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
        if (lon < lon0) lon0 = lon;
        if (lon > lon1) lon1 = lon;
        if (lat < lat0) lat0 = lat;
        if (lat > lat1) lat1 = lat;
      }
    }
  }
  return Number.isFinite(lon0) ? [lon0, lon1, lat0, lat1] : null;
}

/** USPS code to the full state name used by the bundled US basemap. */
const US_STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

/**
 * Normalizes a region value for matching against basemap feature names, so a
 * `State` column holding `NY` joins the `New York` polygon.
 */
export function regionKey(value: string): string {
  const text = value.trim();
  return (US_STATE_NAMES[text.toUpperCase()] ?? text).toLowerCase();
}

const cache = new Map<string, Promise<GeoCollection | null>>();

/** Loads a bundled basemap (US states or world countries). Cached for the session. */
export function loadBasemap(kind: 'us' | 'world'): Promise<GeoCollection | null> {
  if (!cache.has(kind)) {
    const url = kind === 'us' ? 'geo/us-states.json' : 'geo/world.json';
    cache.set(
      kind,
      fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<GeoCollection>) : null))
        .catch(() => null)
    );
  }
  return cache.get(kind)!;
}

export function mercator(lat: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

export function featureRings(f: GeoFeature): number[][][] {
  if (f.geometry.type === 'Polygon') return f.geometry.coordinates;
  if (f.geometry.type === 'MultiPolygon') return f.geometry.coordinates.flat();
  return [];
}

/** Line paths of a feature, as longitudes and latitudes; empty for areas. */
export function featureLines(f: GeoFeature): number[][][] {
  if (f.geometry.type === 'LineString') return [f.geometry.coordinates];
  if (f.geometry.type === 'MultiLineString') return f.geometry.coordinates;
  return [];
}

/** Every longitude/latitude pair a feature is drawn from, areas or lines. */
export function featureVertices(f: GeoFeature): number[][] {
  if (f.geometry.type === 'LineString') return f.geometry.coordinates;
  if (f.geometry.type === 'MultiLineString') return f.geometry.coordinates.flat();
  return featureRings(f).flat();
}

/** True for a polygon or multipolygon feature, the only shapes that can hold points. */
export function isAreaFeature(f: GeoFeature): boolean {
  return f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon';
}

export function isLineFeature(f: GeoFeature): boolean {
  return f.geometry.type === 'LineString' || f.geometry.type === 'MultiLineString';
}

/** Validates imported or saved geometry so a layer never holds an undrawable shape. */
export function isGeoGeometry(value: unknown): value is GeoGeometry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(entry.coordinates)) return false;
  switch (entry.type) {
    case 'Polygon':
    case 'MultiPolygon':
      return entry.coordinates.length > 0;
    case 'LineString':
      return entry.coordinates.length > 1;
    case 'MultiLineString':
      return entry.coordinates.length > 0 && entry.coordinates.every((path) => Array.isArray(path) && path.length > 1);
    default:
      return false;
  }
}

/** Parses a user-supplied GeoJSON (FeatureCollection, Feature, or bare geometry) into map polygons. */
export function parseGeoLayer(text: string, name: string): MapLayer {
  const data = JSON.parse(text);
  const raw: any[] = data.type === 'FeatureCollection' ? data.features ?? [] : [data];
  const features: GeoFeature[] = raw
    .map((f: any) => {
      const geom = f.type === 'Feature' ? f.geometry : f;
      const properties = f.properties && typeof f.properties === 'object' ? f.properties : {};
      return {
        type: 'Feature' as const,
        properties: {
          ...properties,
          name: properties.name ?? properties.NAME ?? properties.ADMIN ?? '',
        },
        geometry: geom,
      };
    })
    .filter((f: any) => isGeoGeometry(f.geometry));
  if (!features.length) throw new Error('No Polygon, MultiPolygon, LineString or MultiLineString features found in this GeoJSON.');
  return createMapLayer({ name, features, source: 'GeoJSON', attribution: 'Local GeoJSON' });
}

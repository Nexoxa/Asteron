export type GeoGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

export type GeoFeature = {
  type: 'Feature';
  // Attribute-table fields travel with the shape, so the layer label, region
  // matching and details can use them; `name` is the one the map draws.
  properties: { name?: string; [field: string]: string | number | boolean | undefined };
  geometry: GeoGeometry;
};

export type GeoCollection = { type: 'FeatureCollection'; features: GeoFeature[] };

export type MapLayer = { name: string; features: GeoFeature[]; source?: string };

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
  return f.geometry.coordinates.flat();
}

/** Parses a user-supplied GeoJSON (FeatureCollection, Feature, or bare geometry) into map polygons. */
export function parseGeoLayer(text: string, name: string): MapLayer {
  const data = JSON.parse(text);
  const raw: any[] = data.type === 'FeatureCollection' ? data.features ?? [] : [data];
  const features: GeoFeature[] = raw
    .map((f: any) => {
      const geom = f.type === 'Feature' ? f.geometry : f;
      return {
        type: 'Feature' as const,
        properties: { name: f.properties?.name ?? f.properties?.NAME ?? f.properties?.ADMIN ?? '' },
        geometry: geom,
      };
    })
    .filter((f: any) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'));
  if (!features.length) throw new Error('No Polygon or MultiPolygon features found in this GeoJSON.');
  return { name, features };
}

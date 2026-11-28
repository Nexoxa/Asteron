export type GeoGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

export type GeoFeature = {
  type: 'Feature';
  properties: { name?: string };
  geometry: GeoGeometry;
};

export type GeoCollection = { type: 'FeatureCollection'; features: GeoFeature[] };

export type MapLayer = { name: string; features: GeoFeature[] };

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

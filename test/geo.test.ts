import { describe, expect, it } from 'vitest';
import {
  createMapLayer,
  layerBounds,
  normalizeMapLayers,
  parseGeoLayer,
  regionKey,
  visibleMapLayers,
  type GeoFeature,
} from '../src/lib/geo';

describe('regionKey', () => {
  it('expands USPS state codes to the bundled basemap names', () => {
    expect(regionKey('NY')).toBe('new york');
    expect(regionKey(' ca ')).toBe('california');
    expect(regionKey('DC')).toBe('district of columbia');
  });

  it('keeps full names and country names, ignoring case and padding', () => {
    expect(regionKey('New York')).toBe('new york');
    expect(regionKey('  Texas ')).toBe('texas');
    expect(regionKey('France')).toBe('france');
  });

  it('returns an empty key for blank values so unmapped rows are skipped', () => {
    expect(regionKey('')).toBe('');
    expect(regionKey('   ')).toBe('');
  });
});

const square: GeoFeature = {
  type: 'Feature',
  properties: { name: 'North' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[-10, 5], [-10, 15], [10, 15], [10, 5], [-10, 5]]],
  },
};

describe('map layers', () => {
  it('parses GeoJSON into a styled, visible feature layer', () => {
    const layer = parseGeoLayer(JSON.stringify({ type: 'FeatureCollection', features: [square] }), 'Zones');
    expect(layer.name).toBe('Zones');
    expect(layer.source).toBe('GeoJSON');
    expect(layer.visible).toBe(true);
    expect(layer.features).toHaveLength(1);
    expect(layer.features[0].properties.name).toBe('North');
    expect(layer.opacity).toBeGreaterThan(0);
    expect(layer.opacity).toBeLessThanOrEqual(1);
  });

  it('normalizes saved layers and older single-layer documents', () => {
    const legacy = normalizeMapLayers([{ name: 'Saved', features: [square] }]);
    expect(legacy).toHaveLength(1);
    expect(legacy[0].name).toBe('Saved');
    expect(legacy[0].kind).toBe('feature');
    expect(legacy[0].visible).toBe(true);
    expect(normalizeMapLayers([{ name: 'Broken', features: [] }, null])).toEqual([]);
  });

  it('honors visibility and combines layer bounds', () => {
    const first = createMapLayer({ name: 'First', features: [square], id: 'a' });
    const second = createMapLayer({
      name: 'Second',
      features: [{ ...square, geometry: { type: 'Polygon', coordinates: [[[20, 20], [20, 30], [30, 30], [30, 20], [20, 20]]] } }],
      id: 'b',
      visible: false,
    });
    expect(visibleMapLayers([first, second]).map((layer) => layer.id)).toEqual(['a']);
    expect(layerBounds([first, second])).toEqual([-10, 10, 5, 15]);
    second.visible = true;
    expect(layerBounds([first, second])).toEqual([-10, 30, 5, 30]);
  });

  it('parses pipeline line layers, mixes them with areas and combines their bounds', () => {
    const line: GeoFeature = {
      type: 'Feature',
      properties: { name: 'North line' },
      geometry: { type: 'LineString', coordinates: [[0, 0], [0, 2]] },
    };
    const layer = parseGeoLayer(JSON.stringify({ type: 'FeatureCollection', features: [line] }), 'Pipelines');
    expect(layer.features).toHaveLength(1);
    expect(layerBounds([layer])).toEqual([0, 0, 0, 2]);
    const mixed = parseGeoLayer(JSON.stringify({ type: 'FeatureCollection', features: [square, line] }), 'Mixed');
    expect(mixed.features).toHaveLength(2);
    expect(layerBounds([mixed])).toEqual([-10, 10, 0, 15]);
    expect(normalizeMapLayers([{ name: 'Pipes', features: [line] }])[0].features[0].geometry.type).toBe('LineString');
  });

  it('rejects GeoJSON without an area or line feature', () => {
    expect(() =>
      parseGeoLayer(
        JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }),
        'Point'
      )
    ).toThrow(/Polygon/);
  });

  it('rejects empty GeoJSON and clamps layer styling', () => {
    expect(() => parseGeoLayer(JSON.stringify({ type: 'FeatureCollection', features: [] }), 'Empty')).toThrow(/Polygon/);
    const layer = createMapLayer({ name: 'Clamped', features: [square], opacity: 4 });
    expect(layer.opacity).toBe(1);
    expect(() => createMapLayer({ name: '  ', features: [square] })).toThrow(/name/);
  });
});

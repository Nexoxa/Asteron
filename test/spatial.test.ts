import { describe, expect, it } from 'vitest';
import {
  compareSpatialGroups,
  distanceBands,
  extractSpatialPoints,
  filterByBounds,
  filterByRadius,
  findCoordinateColumns,
  gridCells,
  haversineKm,
  hotspotClusters,
  layerPointSummary,
  moransI,
  nearestPoints,
  pointInRing,
  quadrantPattern,
  spatialBounds,
  spatialSummary,
  type SpatialPoint,
} from '../src/lib/spatial';
import type { MapLayer } from '../src/lib/geo';

const point = (id: number, lat: number, lon: number, value: number | null = null, category = 'All points'): SpatialPoint => ({
  id,
  lat,
  lon,
  value,
  category,
});

describe('coordinate extraction', () => {
  it('guesses latitude and longitude columns without treating a flat measure as latitude', () => {
    expect(
      findCoordinateColumns([
        { name: 'Store', type: 'number' },
        { name: 'Latitude', type: 'number' },
        { name: 'Longitude', type: 'number' },
        { name: 'Flat', type: 'number' },
      ])
    ).toEqual({ lat: 'Latitude', lon: 'Longitude' });
    expect(findCoordinateColumns([{ name: 'Flat', type: 'number' }, { name: 'Long', type: 'number' }])).toBeNull();
  });

  it('keeps valid rows and drops missing, non-numeric and out-of-range coordinates', () => {
    const points = extractSpatialPoints(
      [
        { __id: 1, Lat: 40.7, Lon: -74, Sales: 12, Region: 'East' },
        { __id: 2, Lat: '', Lon: -74, Sales: 3, Region: 'East' },
        { __id: 3, Lat: 95, Lon: 0, Sales: 8, Region: 'West' },
        { __id: 4, Lat: 34, Lon: 'nope', Sales: 9, Region: 'West' },
        { __id: 5, Lat: 34, Lon: -118, Sales: '', Region: '' },
      ],
      'Lat',
      'Lon',
      'Sales',
      'Region'
    );
    expect(points).toEqual([
      { id: 1, lat: 40.7, lon: -74, value: 12, category: 'East' },
      { id: 5, lat: 34, lon: -118, value: null, category: 'Unspecified' },
    ]);
  });
});

describe('distances and extents', () => {
  it('measures known great-circle distances', () => {
    expect(haversineKm(40.7128, -74.006, 34.0522, -118.2437)).toBeCloseTo(3936, 0);
    expect(haversineKm(51.5074, -0.1278, 48.8566, 2.3522)).toBeCloseTo(343.5, 0);
  });

  it('computes bounds, area and centroid for an equatorial square', () => {
    const points = [point(1, 0, 0), point(2, 0, 2), point(3, 2, 0), point(4, 2, 2)];
    const bounds = spatialBounds(points)!;
    expect(bounds.minLat).toBe(0);
    expect(bounds.maxLon).toBe(2);
    expect(bounds.widthKm).toBeCloseTo(222.39, 0);
    expect(bounds.heightKm).toBeCloseTo(222.39, 0);
    expect(bounds.areaKm2).toBeCloseTo(49458, -2);
    const summary = spatialSummary(points)!;
    expect(summary.centroid.lat).toBeCloseTo(1);
    expect(summary.centroid.lon).toBeCloseTo(1);
    expect(summary.n).toBe(4);
    expect(summary.uniqueLocations).toBe(4);
    expect(summary.coincident).toBe(0);
    expect(summary.pattern).toBe('dispersed');
  });

  it('filters by radius and rectangle inclusively', () => {
    const points = [point(1, 0, 0), point(2, 0, 0.01), point(3, 0, 1)];
    expect(filterByRadius(points, { lat: 0, lon: 0 }, 1.2).map((entry) => entry.id)).toEqual([1, 2]);
    const bounds = spatialBounds([point(1, -1, -1), point(2, 1, 1)])!;
    expect(filterByBounds(points, bounds).map((entry) => entry.id)).toEqual([1, 2, 3]);
  });
});

describe('spatial summaries', () => {
  it('reports clustered nearest-neighbour structure for two tight groups far apart', () => {
    const points: SpatialPoint[] = [];
    for (let index = 0; index < 5; index++) {
      points.push(point(index + 1, index * 0.0001, 0));
      points.push(point(index + 6, index * 0.0001, 1));
    }
    const summary = spatialSummary(points)!;
    expect(summary.coincident).toBe(0);
    expect(summary.nearest!.meanKm).toBeLessThan(1);
    expect(summary.nearestNeighborIndex).toBeLessThan(0.2);
    expect(summary.pattern).toBe('clustered');
  });

  it('counts repeated coordinates once for nearest distances and density', () => {
    const points: SpatialPoint[] = [];
    for (let index = 0; index < 10; index++) {
      points.push(point(index + 1, 0, 0));
      points.push(point(index + 11, 0, 1));
      points.push(point(index + 21, 1, 0));
    }
    const summary = spatialSummary(points)!;
    expect(summary.n).toBe(30);
    expect(summary.uniqueLocations).toBe(3);
    expect(summary.coincident).toBe(27);
    expect(summary.nearest!.meanKm).toBeGreaterThan(50);
  });

  it('places nearest points in distance order and uses stable ids for ties', () => {
    const points = [point(1, 0, 0), point(2, 0, 0.01), point(3, 0, 1)];
    expect(nearestPoints(points, { lat: 0, lon: 0 }, 2).map((entry) => entry.id)).toEqual([1, 2]);
  });

  it('counts points in concentric distance bands', () => {
    const points = [point(1, 0, 0), point(2, 0, 0.05), point(3, 0, 0.5), point(4, 0, 5)];
    const bands = distanceBands(points, { lat: 0, lon: 0 }, [10, 100]);
    expect(bands.map((band) => band.count)).toEqual([2, 1, 1]);
    expect(bands.map((band) => band.share)).toEqual([0.5, 0.25, 0.25]);
    expect(bands[2].hiKm).toBe(Infinity);
  });

  it('groups points into local square-kilometre cells', () => {
    const points = [point(1, 0, 0), point(2, 0, 0.001), point(3, 0, 0.03), point(4, 0.03, 0.03)];
    const cells = gridCells(points, 2);
    expect(cells.reduce((total, cell) => total + cell.count, 0)).toBe(4);
    expect(cells[0].count).toBe(2);
    expect(cells.every((cell) => cell.pointIds.length === cell.count)).toBe(true);
  });

  it('compares groups by footprint and treats ungrouped points as one layer', () => {
    const points = [
      point(1, 0, 0, 10, 'North'),
      point(2, 0, 0.01, 20, 'North'),
      point(3, 1, 1, 30, 'South'),
    ];
    const groups = compareSpatialGroups(points, 'Region');
    expect(groups.map((group) => group.label)).toEqual(['North', 'South']);
    expect(groups[0].meanValue).toBe(15);
    expect(groups[0].meanNearestKm).toBeLessThan(2);
    expect(compareSpatialGroups(points)[0].label).toBe('All points');
  });
});

describe('clustering and pattern detection', () => {
  it('finds two dense DBSCAN clusters and leaves a sparse point as noise', () => {
    const points = [
      point(1, 0, 0),
      point(2, 0, 0.001),
      point(3, 0, 0.002),
      point(4, 1, 1),
      point(5, 1, 1.001),
      point(6, 1, 1.002),
      point(7, 0.5, 0.5, 99),
    ];
    const result = hotspotClusters(points, 1, 3);
    expect(result.clusters).toHaveLength(2);
    expect(result.clusters.map((cluster) => cluster.size)).toEqual([3, 3]);
    expect(result.noise).toBe(1);
    expect(result.clusters[0].pointIds).toHaveLength(3);
    expect(result.clusters[0].radiusKm).toBeLessThan(0.5);
  });

  it('returns only noise when the neighbourhood is smaller than minPoints', () => {
    const result = hotspotClusters([point(1, 0, 0), point(2, 0, 0.001)], 1, 4);
    expect(result.clusters).toEqual([]);
    expect(result.noise).toBe(2);
  });

  it('tests quadrant balance and reports a dominant quadrant', () => {
    const points = [
      ...Array.from({ length: 10 }, (_, index) => point(index + 1, 2, 2)),
      ...Array.from({ length: 2 }, (_, index) => point(index + 11, index * 0.01, index * 0.01)),
    ];
    const result = quadrantPattern(points)!;
    expect(result.counts.find((entry) => entry.label === 'NE')!.count).toBe(10);
    expect(result.dominant).toBe('NE');
    expect(result.df).toBe(3);
  });

  it('detects positive spatial autocorrelation in a smooth gradient and negative in a checkerboard', () => {
    const gradient: SpatialPoint[] = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) gradient.push(point(row * 5 + col + 1, row, col, col));
    }
    const positive = moransI(gradient)!;
    expect(positive.i).toBeGreaterThan(0.25);
    expect(positive.pattern).toBe('clustered');

    const checkerboard: SpatialPoint[] = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        checkerboard.push(point(row * 4 + col + 1, row, col, (row + col) % 2));
      }
    }
    const negative = moransI(checkerboard)!;
    expect(negative.i).toBeLessThan(0);
    expect(negative.pattern).toBe('dispersed');
  });
});

describe('multilayer point-in-polygon analysis', () => {
  const square = (name: string, minLon: number, maxLon: number, minLat: number, maxLat: number) => ({
    type: 'Feature' as const,
    properties: { name },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [[
        [minLon, minLat],
        [minLon, maxLat],
        [maxLon, maxLat],
        [maxLon, minLat],
        [minLon, minLat],
      ]],
    },
  });
  const layers: MapLayer[] = [
    {
      id: 'zones',
      name: 'Zones',
      kind: 'feature',
      visible: true,
      color: '#000',
      stroke: '#000',
      opacity: 1,
      attribution: 'Synthetic test zones',
      features: [square('West', -2, 0, -1, 1), square('East', 0, 2, -1, 1)],
    },
    {
      id: 'hidden',
      name: 'Hidden',
      kind: 'feature',
      visible: false,
      color: '#000',
      stroke: '#000',
      opacity: 1,
      features: [square('Ignored', -5, 5, -5, 5)],
    },
    {
      id: 'reference',
      name: 'Reference',
      kind: 'reference',
      visible: true,
      color: '#000',
      stroke: '#000',
      opacity: 1,
      features: [square('Not a data layer', -5, 5, -5, 5)],
    },
  ];

  it('tests points against outer rings and holes', () => {
    expect(pointInRing(0, 0, [[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]])).toBe(true);
    expect(pointInRing(3, 0, [[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]])).toBe(false);
  });

  it('summarises visible feature layers and counts unmatched points', () => {
    const points = [point(1, 0, -1, 10), point(2, 0, 1, 20), point(3, 5, 5, 30, 'Outside')];
    const summaries = layerPointSummary(points, layers);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].layerName).toBe('Zones');
    expect(summaries[0].matched).toBe(2);
    expect(summaries[0].unmatched).toBe(1);
    expect(summaries[0].features.map((feature) => feature.featureName)).toEqual(['East', 'West']);
    expect(summaries[0].features.find((feature) => feature.featureName === 'West')!.meanValue).toBe(10);
    expect(summaries[0].features.find((feature) => feature.featureName === 'West')!.pointIds).toEqual([1]);
  });
});

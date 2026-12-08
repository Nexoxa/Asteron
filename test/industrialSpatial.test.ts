import { describe, expect, it } from 'vitest';
import type { MapLayer } from '../src/lib/geo';
import {
  assetTypeCounts,
  extractIndustrialAssets,
  findIndustrialColumns,
  monitorAssets,
  pipelineCorridor,
  pipelineNetwork,
  pointToPathKm,
  siteCoverage,
  type IndustrialAsset,
} from '../src/lib/industrialSpatial';

const asset = (
  id: number,
  name: string,
  type: string,
  lat: number,
  lon: number,
  extra: Partial<IndustrialAsset> = {}
): IndustrialAsset => ({
  id,
  asset: name,
  type,
  status: 'Active',
  lat,
  lon,
  value: null,
  lastSeen: null,
  ...extra,
});

describe('industrial columns and extraction', () => {
  it('guesses asset, type, status, activity and measure columns from an asset table', () => {
    const guess = findIndustrialColumns([
      { name: 'Well', type: 'string' },
      { name: 'Asset Type', type: 'string' },
      { name: 'Status', type: 'string' },
      { name: 'Spud Date', type: 'date' },
      { name: 'Gas MCF', type: 'number' },
      { name: 'Latitude', type: 'number' },
      { name: 'Longitude', type: 'number' },
    ]);
    expect(guess).toEqual({
      asset: 'Well',
      type: 'Asset Type',
      status: 'Status',
      date: 'Spud Date',
      measure: 'Gas MCF',
    });
  });

  it('prefers a Status column over a State column', () => {
    const guess = findIndustrialColumns([
      { name: 'Well', type: 'string' },
      { name: 'State', type: 'string' },
      { name: 'Status', type: 'string' },
      { name: 'Spud Date', type: 'date' },
      { name: 'Gas MCF', type: 'number' },
    ]);
    expect(guess.status).toBe('Status');
    expect(guess.asset).toBe('Well');
    expect(guess.measure).toBe('Gas MCF');
  });

  it('keeps located assets, dates and measures, and counts skipped and undated rows', () => {
    const result = extractIndustrialAssets(
      [
        {
          __id: 4,
          Asset: 'DC-01',
          'Asset Type': 'Distribution centre',
          Status: 'Active',
          'Last Delivery': '2026-11-20',
          'Weekly Demand': 1200,
          Lat: 33.75,
          Lon: -84.39,
        },
        { __id: 5, Asset: '', 'Asset Type': '', Status: '', 'Last Delivery': 'not a date', 'Weekly Demand': '', Lat: 40, Lon: '' },
        { __id: 6, Asset: 'ST-01', 'Asset Type': 'Store', Status: 'Seasonal', 'Last Delivery': '', 'Weekly Demand': '80', Lat: 95, Lon: 0 },
      ],
      'Lat',
      'Lon',
      { asset: 'Asset', type: 'Asset Type', status: 'Status', date: 'Last Delivery', measure: 'Weekly Demand' }
    );
    expect(result.skipped).toBe(2);
    expect(result.undated).toBe(0);
    expect(result.assets).toHaveLength(1);
    expect(result.assets[0]).toEqual({
      id: 4,
      asset: 'DC-01',
      type: 'Distribution centre',
      status: 'Active',
      lat: 33.75,
      lon: -84.39,
      value: 1200,
      lastSeen: '2026-11-20',
    });
  });

  it('falls back to labelled rows and counts unreadable dates', () => {
    const result = extractIndustrialAssets(
      [
        { __id: 0, Lat: 1, Lon: 1, Day: 'garbage' },
        { __id: 1, Lat: 2, Lon: 2, Day: '2026-01-05T10:30:00Z' },
      ],
      'Lat',
      'Lon',
      { date: 'Day' }
    );
    expect(result.assets.map((entry) => entry.asset)).toEqual(['Row 0', 'Row 1']);
    expect(result.assets.every((entry) => entry.type === 'All assets')).toBe(true);
    expect(result.assets[1].lastSeen).toBe('2026-01-05');
    expect(result.undated).toBe(1);
  });

  it('counts asset types by size', () => {
    expect(
      assetTypeCounts([
        asset(1, 'a', 'Store', 0, 0),
        asset(2, 'b', 'Store', 0, 0),
        asset(3, 'c', 'Distribution centre', 0, 0),
      ])
    ).toEqual([
      { label: 'Store', count: 2 },
      { label: 'Distribution centre', count: 1 },
    ]);
  });
});

describe('site coverage', () => {
  const sites = [asset(1, 'DC-A', 'Distribution centre', 0, 0), asset(2, 'DC-B', 'Distribution centre', 0, 10)];
  const demand = [
    asset(10, 'ST-1', 'Store', 0, 0.5, { value: 100 }),
    asset(11, 'ST-2', 'Store', 0, 9, { value: 50 }),
    asset(12, 'ST-3', 'Store', 0, 30, { value: 25 }),
  ];

  it('assigns each demand point to its nearest site and counts radius coverage', () => {
    const result = siteCoverage(demand, sites, 100);
    expect(result.covered).toBe(1);
    expect(result.uncovered).toBe(2);
    expect(result.coverageShare).toBeCloseTo(1 / 3);
    expect(result.assignments.find((entry) => entry.id === 10)!.siteName).toBe('DC-A');
    expect(result.assignments.find((entry) => entry.id === 11)!.siteName).toBe('DC-B');
    expect(result.assignments.find((entry) => entry.id === 10)!.distanceKm).toBeCloseTo(55.6, 0);
    expect(result.meanKm).toBeGreaterThan(0);
    expect(result.medianKm).toBeCloseTo(111.2, 0);
    expect(result.p90Km).toBeCloseTo(result.assignments.find((entry) => entry.id === 12)!.distanceKm);
    expect(result.farthest.map((entry) => entry.id)).toEqual([12, 11]);
  });

  it('reports site load, covered counts and measure sums', () => {
    const result = siteCoverage(demand, sites, 100);
    const a = result.sites.find((site) => site.siteName === 'DC-A')!;
    const b = result.sites.find((site) => site.siteName === 'DC-B')!;
    expect(a.assigned).toBe(1);
    expect(a.covered).toBe(1);
    expect(a.valueSum).toBe(100);
    expect(b.assigned).toBe(2);
    expect(b.covered).toBe(0);
    expect(b.valueSum).toBe(75);
    expect(result.sites[0].assigned).toBe(2);
  });

  it('reports everything as uncovered when no site exists', () => {
    const result = siteCoverage(demand, [], 100);
    expect(result.assignments).toEqual([]);
    expect(result.covered).toBe(0);
    expect(result.uncovered).toBe(3);
    expect(result.coverageShare).toBe(0);
    expect(result.meanKm).toBeNull();
  });
});

describe('asset monitoring', () => {
  it('ages assets from the as-of day and flags anything past the threshold', () => {
    const result = monitorAssets(
      [
        asset(1, 'W-1', 'Well', 0, 0, { lastSeen: '2026-01-01', status: 'Producing' }),
        asset(2, 'W-2', 'Well', 0, 1, { lastSeen: '2026-02-20' }),
        asset(3, 'W-3', 'Well', 0, 2, { lastSeen: '2026-02-01' }),
        asset(4, 'W-4', 'Well', 0, 3),
      ],
      '2026-03-01',
      30
    );
    expect(result.dated).toHaveLength(3);
    expect(result.undated).toBe(1);
    expect(result.stale.map((entry) => [entry.id, entry.ageDays])).toEqual([[1, 59]]);
    expect(result.fresh).toBe(2);
    expect(result.medianAgeDays).toBe(28);
    expect(result.oldest[0].asset).toBe('W-1');
    expect(result.oldest[0].status).toBe('Producing');
  });

  it('returns an undated result for an unreadable reference day', () => {
    const result = monitorAssets([asset(1, 'W-1', 'Well', 0, 0, { lastSeen: '2026-01-01' })], 'tomorrow', 30);
    expect(result.dated).toEqual([]);
    expect(result.undated).toBe(1);
    expect(result.medianAgeDays).toBeNull();
  });
});

describe('pipeline network', () => {
  const lineLayer: MapLayer = {
    id: 'pipes',
    name: 'Pipelines',
    kind: 'feature',
    visible: true,
    color: '#000',
    stroke: '#000',
    opacity: 0.8,
    features: [
      {
        type: 'Feature',
        properties: { name: 'North line' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [0, 0],
            [0, 1],
          ],
        },
      },
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [10, 0],
              [10, 1],
            ],
            [
              [20, 0],
              [20, 1],
            ],
          ],
        },
      },
    ],
  };
  const polygonLayer: MapLayer = {
    ...lineLayer,
    id: 'zones',
    name: 'Zones',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Zone' },
        geometry: {
          type: 'Polygon',
          coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
        },
      },
    ],
  };

  it('measures each line path and summarises layers', () => {
    const network = pipelineNetwork([lineLayer, polygonLayer]);
    expect(network.segments).toHaveLength(3);
    expect(network.segments[0].name).toBe('North line');
    expect(network.segments[0].lengthKm).toBeCloseTo(111.2, 0);
    expect(network.layers).toEqual([
      { layerId: 'pipes', layerName: 'Pipelines', segments: 3, lengthKm: expect.closeTo(network.totalKm, 5) },
    ]);
    expect(network.totalKm).toBeCloseTo(333.6, 0);
  });

  it('ignores hidden layers and hidden line features', () => {
    expect(pipelineNetwork([{ ...lineLayer, visible: false }, polygonLayer]).segments).toEqual([]);
    expect(pipelineNetwork([]).totalKm).toBe(0);
  });

  it('measures point-to-segment distance including beyond the path ends', () => {
    // A horizontal line: longitude 0 to 2 at latitude 0.
    const path = [
      [0, 0],
      [2, 0],
    ];
    expect(pointToPathKm(0.5, 1, path)).toBeCloseTo(55.3, 0);
    expect(pointToPathKm(0, -1, path)).toBeCloseTo(111.3, 0);
    expect(pointToPathKm(0, 3, path)).toBeCloseTo(111.3, 0);
  });

  it('assigns assets to the nearest segment and counts the corridor', () => {
    const { segments } = pipelineNetwork([lineLayer]);
    const assets = [
      asset(1, 'W-1', 'Well', 0, 0.2, { value: 10 }),
      asset(2, 'W-2', 'Well', 0, 0.8, { value: 5 }),
      asset(3, 'W-3', 'Well', 0, 5, { value: 7 }),
    ];
    const result = pipelineCorridor(assets, segments, 50);
    expect(result.within.map((entry) => entry.asset)).toEqual(['W-1']);
    expect(result.outside).toBe(2);
    expect(result.within[0].segmentName).toBe('North line');
    expect(result.within[0].distanceKm).toBeCloseTo(22.3, 0);
    expect(result.segments[0].assets).toBe(1);
    expect(result.segments[0].valueSum).toBe(10);
  });

  it('reports every asset outside when there is no pipeline layer', () => {
    const result = pipelineCorridor([asset(1, 'W-1', 'Well', 0, 0)], [], 50);
    expect(result.within).toEqual([]);
    expect(result.outside).toBe(1);
    expect(result.segments).toEqual([]);
  });
});

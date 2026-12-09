import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../src/lib/types';
import { buildDataset } from '../src/lib/data';
import { findEnergyColumns } from '../src/lib/energy';
import { analyzeSpacing, spacingWells, type SpacingWell } from '../src/lib/wellSpacing';

const columns: Column[] = [
  { name: 'Well', type: 'string' },
  { name: 'Facility', type: 'string' },
  { name: 'Formation', type: 'string' },
  { name: 'Date', type: 'date' },
  { name: 'Oil BBL/d', type: 'number' },
  { name: 'Depth ft', type: 'number' },
  { name: 'Latitude', type: 'number' },
  { name: 'Longitude', type: 'number' },
];

const row = (id: number, well: string, date: string, lat: number, lon: number, depth: number): Row => ({
  __id: id,
  Well: well,
  Facility: 'Hub A',
  Formation: 'Wolfcamp',
  Date: date,
  'Oil BBL/d': 500,
  'Depth ft': depth,
  Latitude: lat,
  Longitude: lon,
});

const well = (name: string, lat: number, lon: number, depthFt: number): SpacingWell => ({
  well: name,
  facility: 'Hub A',
  formation: 'Wolfcamp',
  lat,
  lon,
  depthFt,
  eastKm: (lon - 0) * 111.32,
  northKm: lat * 110.574,
  depthKm: depthFt * 0.0003048,
});

describe('wellhead extraction', () => {
  it('keeps the latest dated wellhead and drops invalid coordinates', () => {
    const wells = spacingWells(
      [
        row(1, 'W-1', '2026-01-01', 0, 0, 8000),
        row(2, 'W-1', '2026-03-01', 0, 0, 9000),
        row(3, 'W-2', '2026-01-01', 0, 0.01, 10000),
        row(4, 'W-3', '2026-01-01', 95, 0, 9000),
        row(5, 'W-4', '', 0, 0.02, 9000),
      ],
      findEnergyColumns(columns)
    );
    expect(wells.map((entry) => entry.well)).toEqual(['W-1', 'W-2']);
    expect(wells.find((entry) => entry.well === 'W-1')!.depthFt).toBe(9000);
  });

  it('needs well, latitude, longitude and depth columns', () => {
    expect(spacingWells([], findEnergyColumns(columns))).toEqual([]);
    expect(spacingWells([row(1, 'W-1', '2026-01-01', 0, 0, 8000)], findEnergyColumns(columns))).toHaveLength(1);
    expect(spacingWells([row(1, 'W-1', '2026-01-01', 0, 0, 8000)], { ...findEnergyColumns(columns), depth: '' })).toEqual([]);
  });
});

describe('3D spacing calculations', () => {
  it('computes surface, vertical and straight-line distance', () => {
    const analysis = analyzeSpacing([well('A', 0, 0, 10000), well('B', 0, 0.01, 10000)]);
    expect(analysis.pairs).toHaveLength(1);
    const pair = analysis.pairs[0];
    expect(pair.surfaceKm).toBeCloseTo(1.112, 2);
    expect(pair.verticalM).toBe(0);
    expect(pair.distance3dKm).toBeCloseTo(pair.surfaceKm, 9);
    expect(pair.stacked).toBe(false);
  });

  it('treats same-surface wells at different depths as stacked', () => {
    const analysis = analyzeSpacing([well('A', 0, 0, 8000), well('B', 0, 0, 10000)]);
    const pair = analysis.pairs[0];
    expect(pair.surfaceKm).toBe(0);
    expect(pair.verticalM).toBeCloseTo(609.6, 3);
    expect(pair.distance3dKm).toBeCloseTo(0.6096, 6);
    expect(pair.stacked).toBe(true);
    expect(analysis.stackedPairs).toBe(1);
    expect(analysis.neighbors[0]).toMatchObject({ well: 'A', other: 'B', stacked: true });
  });

  it('picks the nearest well by 3D distance, not only surface distance', () => {
    const analysis = analyzeSpacing([
      well('A', 0, 0, 10000),
      well('B', 0, 0.01, 10000),
      well('C', 0, 0, 12000),
    ]);
    const nearestA = analysis.neighbors.find((entry) => entry.well === 'A')!;
    expect(nearestA.other).toBe('C');
    expect(nearestA.distance3dKm).toBeCloseTo(0.6096, 4);
  });

  it('computes the convex-hull area and acres per well', () => {
    const analysis = analyzeSpacing([
      well('A', 0, 0, 9000),
      well('B', 0, 0.01, 9000),
      well('C', 0.01, 0, 9000),
      well('D', 0.01, 0.01, 9000),
    ]);
    expect(analysis.hullAreaKm2).toBeCloseTo(1.231, 2);
    expect(analysis.acresPerWell).toBeCloseTo((1.231 * 247.105) / 4, 1);
    expect(analysis.extentKm!.east).toBeCloseTo(1.112, 2);
    expect(analysis.extentKm!.north).toBeCloseTo(1.106, 2);
  });

  it('reports a single well without pairs or an area', () => {
    const analysis = analyzeSpacing([well('A', 0, 0, 9000)]);
    expect(analysis.pairs).toEqual([]);
    expect(analysis.neighbors).toEqual([]);
    expect(analysis.closest).toBeNull();
    expect(analysis.hullAreaKm2).toBeNull();
    expect(analysis.acresPerWell).toBeNull();
  });
});

describe('energy field spacing', () => {
  it('finds 20 wells, 190 pairs and four facility groups', () => {
    const dataset = buildDataset('energy');
    const wells = spacingWells(dataset.rows, findEnergyColumns(dataset.columns));
    expect(wells).toHaveLength(20);
    const analysis = analyzeSpacing(wells);
    expect(analysis.pairs).toHaveLength(190);
    expect(analysis.neighbors).toHaveLength(20);
    expect(analysis.closest!.distance3dKm).toBeLessThan(50);
    expect(analysis.hullAreaKm2).toBeGreaterThan(0);
    expect(analysis.acresPerWell).toBeGreaterThan(0);
    expect(analysis.stackedPairs).toBe(0);
    expect(new Set(wells.map((entry) => entry.facility)).size).toBe(4);

    const permian = analyzeSpacing(wells.filter((entry) => entry.facility === 'Permian Hub'));
    expect(permian.wells).toHaveLength(5);
    expect(permian.pairs).toHaveLength(10);
    expect(permian.closest!.distance3dKm).toBeLessThan(50);
    expect(permian.acresPerWell).toBeGreaterThan(0);
  });
});

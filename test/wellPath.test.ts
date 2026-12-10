import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../src/lib/types';
import { buildDataset } from '../src/lib/data';
import { analyzeWellPaths, findSurveyColumns, minimumCurvature, segmentDistance, surveyWells } from '../src/lib/wellPath';

const columns: Column[] = [
  { name: 'Well', type: 'string' },
  { name: 'Facility', type: 'string' },
  { name: 'Formation', type: 'string' },
  { name: 'MD ft', type: 'number' },
  { name: 'Inclination deg', type: 'number' },
  { name: 'Azimuth deg', type: 'number' },
  { name: 'TVD ft', type: 'number' },
  { name: 'Northing ft', type: 'number' },
  { name: 'Easting ft', type: 'number' },
];

const station = (well: string, md: number, inc: number, az: number, tvd: number, north: number, east: number): Row => ({
  __id: md + north,
  Well: well,
  Facility: 'Pad A',
  Formation: 'Wolfcamp',
  'MD ft': md,
  'Inclination deg': inc,
  'Azimuth deg': az,
  'TVD ft': tvd,
  'Northing ft': north,
  'Easting ft': east,
});

const vertical = (well: string, north: number): Row[] => [
  station(well, 0, 0, 0, 0, north, 0),
  station(well, 3000, 0, 0, 3000, north, 0),
  station(well, 6000, 0, 0, 6000, north, 0),
];

describe('survey columns and positions', () => {
  it('guesses survey columns', () => {
    const guessed = findSurveyColumns(columns);
    expect(guessed).toMatchObject({
      well: 'Well',
      md: 'MD ft',
      inclination: 'Inclination deg',
      azimuth: 'Azimuth deg',
      tvd: 'TVD ft',
      northing: 'Northing ft',
      easting: 'Easting ft',
    });
  });

  it('integrates a vertical well with minimum curvature', () => {
    const stations = minimumCurvature([
      { md: 0, inclination: 0, azimuth: 0 },
      { md: 1000, inclination: 0, azimuth: 0 },
      { md: 2000, inclination: 0, azimuth: 0 },
    ]);
    expect(stations[1].tvd).toBeCloseTo(1000, 6);
    expect(stations[2].tvd).toBeCloseTo(2000, 6);
    expect(stations[2].northing).toBeCloseTo(0, 6);
    expect(stations[2].easting).toBeCloseTo(0, 6);
  });

  it('integrates a 90-degree build and reports horizontal displacement', () => {
    const stations = minimumCurvature([
      { md: 0, inclination: 0, azimuth: 0 },
      { md: 1000, inclination: 0, azimuth: 0 },
      { md: 2000, inclination: 90, azimuth: 0 },
      { md: 4000, inclination: 90, azimuth: 0 },
    ]);
    expect(stations[1].tvd).toBeCloseTo(1000, 3);
    expect(stations[2].tvd).toBeGreaterThan(1000);
    expect(stations[2].tvd).toBeLessThan(2000);
    expect(stations[2].northing).toBeGreaterThan(0);
    expect(stations[3].northing).toBeGreaterThan(stations[2].northing);
  });

  it('uses supplied TVD and coordinates without integrating', () => {
    const wells = surveyWells(vertical('W-1', 500), findSurveyColumns(columns));
    expect(wells[0].stations[2]).toMatchObject({ tvd: 6000, northing: 500, easting: 0 });
  });

  it('needs a well and measured depth', () => {
    expect(surveyWells(vertical('W-1', 0), { ...findSurveyColumns(columns), md: '' })).toEqual([]);
    expect(surveyWells([station('W-1', 0, 0, 0, 0, 0, 0)], findSurveyColumns(columns))).toEqual([]);
  });
});

describe('minimum separation', () => {
  it('computes the closest distance between two segments', () => {
    const result = segmentDistance([0, 0, 0], [0, 0, 100], [100, 0, 0], [100, 0, 100]);
    expect(result.distance).toBeCloseTo(100, 9);
    expect(result.s).toBeCloseTo(0, 6);
    expect(result.t).toBeCloseTo(0, 6);
  });

  it('finds 1,000 ft between two vertical wells', () => {
    const wells = surveyWells([...vertical('A', 0), ...vertical('B', 1000)], findSurveyColumns(columns));
    const analysis = analyzeWellPaths(wells);
    expect(analysis.pairs).toHaveLength(1);
    expect(analysis.minDistanceFt).toBeCloseTo(1000, 6);
    expect(analysis.closest).toMatchObject({ a: 'A', b: 'B' });
    expect(analysis.within1000Ft).toBe(1);
  });

  it('finds 600 ft between parallel horizontal wells', () => {
    const horizontal = (well: string, east: number): Row[] => [
      station(well, 0, 0, 0, 0, 2000, east),
      station(well, 1500, 60, 0, 1400, 2300, east),
      station(well, 3000, 90, 0, 2500, 3800, east),
      station(well, 6000, 90, 0, 2600, 6800, east),
    ];
    const wells = surveyWells([...horizontal('C', 0), ...horizontal('D', 600)], findSurveyColumns(columns));
    const analysis = analyzeWellPaths(wells);
    expect(analysis.minDistanceFt).toBeCloseTo(600, 6);
    expect(analysis.closest).toMatchObject({ a: 'C', b: 'D' });
    expect(analysis.within500Ft).toBe(0);
  });

  it('reports one well without pairs', () => {
    const analysis = analyzeWellPaths(surveyWells(vertical('A', 0), findSurveyColumns(columns)));
    expect(analysis.pairs).toEqual([]);
    expect(analysis.minDistanceFt).toBeNull();
  });
});

describe('survey sample', () => {
  it('ships four survey wells with a 600 ft closest pair', () => {
    const dataset = buildDataset('survey');
    expect(dataset.name).toBe('Well Survey Pad');
    expect(dataset.rows).toHaveLength(14);
    expect(dataset.columns.map((column) => column.name)).toContain('MD ft');
    const wells = surveyWells(dataset.rows, findSurveyColumns(dataset.columns));
    expect(wells).toHaveLength(4);
    const analysis = analyzeWellPaths(wells);
    expect(analysis.stations).toBe(14);
    expect(analysis.pairs).toHaveLength(6);
    expect(analysis.minDistanceFt).toBeCloseTo(600, 6);
    expect(analysis.closest).toMatchObject({ a: 'Horizontal C', b: 'Horizontal D' });
    expect(buildDataset('survey').rows).toEqual(dataset.rows);
  });
});

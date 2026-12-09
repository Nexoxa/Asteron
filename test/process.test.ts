import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../src/lib/types';
import { buildDataset } from '../src/lib/data';
import {
  compareParameterByGroup,
  detectDeviations,
  detectShifts,
  operatingConditions,
  optimizeProcess,
  parameterKind,
  processProfiles,
} from '../src/lib/process';

const row = (id: number, extra: Record<string, unknown>): Row => ({ __id: id, ...extra });

const columns: Column[] = [
  { name: 'Machine', type: 'string' },
  { name: 'Temperature C', type: 'number' },
  { name: 'Pressure Bar', type: 'number' },
];

describe('process parameter profiles', () => {
  it('recognises physical parameter names', () => {
    expect(parameterKind('Temperature C')).toBe('temperature');
    expect(parameterKind('Reactor Pressure')).toBe('pressure');
    expect(parameterKind('Flow Rate L/min')).toBe('flow');
    expect(parameterKind('Speed RPM')).toBe('speed');
    expect(parameterKind('Viscosity cP')).toBe('other');
  });

  it('summarises spread, drift and autocorrelation', () => {
    const rows = Array.from({ length: 10 }, (_, index) => row(index, { Machine: 'A', 'Temperature C': index + 1 }));
    const profiles = processProfiles(rows, columns);
    const temperature = profiles.find((profile) => profile.name === 'Temperature C')!;
    expect(temperature.kind).toBe('temperature');
    expect(temperature.count).toBe(10);
    expect(temperature.missing).toBe(0);
    expect(temperature.mean).toBeCloseTo(5.5, 9);
    expect(temperature.median).toBeCloseTo(5.5, 9);
    expect(temperature.min).toBe(1);
    expect(temperature.max).toBe(10);
    expect(temperature.drift).toBeCloseTo(9, 9);
    expect(temperature.autocorrelation).toBeCloseTo(1, 6);
    expect(temperature.cv).toBeCloseTo(temperature.sd! / 5.5, 9);
  });

  it('counts missing values and robust deviations', () => {
    const values = [100, 100.2, 99.8, 100.1, 99.9, 100, 100.3, 99.7, 100.1, 180];
    const rows = values.map((value, index) => row(index, { Machine: 'A', 'Temperature C': value, 'Pressure Bar': '' }));
    const temperature = processProfiles(rows, columns).find((profile) => profile.name === 'Temperature C')!;
    expect(temperature.deviations).toBe(1);
    expect(temperature.count).toBe(10);
    expect(processProfiles(rows, columns).find((profile) => profile.name === 'Pressure Bar')!.count).toBe(0);
  });
});

describe('process comparisons and operating conditions', () => {
  const rows: Row[] = [
    row(0, { Machine: 'Reactor A', 'Temperature C': 170, 'Pressure Bar': 6 }),
    row(1, { Machine: 'Reactor A', 'Temperature C': 171, 'Pressure Bar': 6.1 }),
    row(2, { Machine: 'Reactor A', 'Temperature C': 172, 'Pressure Bar': 6.2 }),
    row(3, { Machine: 'Reactor B', 'Temperature C': 190, 'Pressure Bar': 6 }),
    row(4, { Machine: 'Reactor B', 'Temperature C': 191, 'Pressure Bar': 6.1 }),
    row(5, { Machine: 'Reactor B', 'Temperature C': 192, 'Pressure Bar': 6.2 }),
  ];

  it('compares a parameter across groups with offsets and ANOVA', () => {
    const comparison = compareParameterByGroup(rows, 'Temperature C', 'Machine')!;
    expect(comparison.groups.map((group) => group.name)).toEqual(['Reactor B', 'Reactor A']);
    expect(comparison.groups[0].mean).toBeCloseTo(191, 9);
    expect(comparison.groups[0].delta).toBeCloseTo(10, 9);
    expect(comparison.groups[0].z!).toBeGreaterThan(0);
    expect(comparison.groups[1].z!).toBeLessThan(0);
    expect(comparison.spread).toBeCloseTo(20, 9);
    expect(comparison.anova).not.toBeNull();
    expect(comparison.anova!.significant).toBe(true);
    expect(comparison.anova!.p).toBeLessThan(0.05);
    expect(comparison.anova!.etaSquared).toBeGreaterThan(0.9);
    expect(compareParameterByGroup(rows, 'Temperature C', 'Missing')).toBeNull();
  });

  it('builds an operating-condition matrix with high and low offsets', () => {
    const matrix = operatingConditions(rows, ['Temperature C', 'Pressure Bar'], 'Machine', 0.8);
    expect(matrix.groups).toEqual(['Reactor A', 'Reactor B']);
    expect(matrix.parameters).toEqual(['Temperature C', 'Pressure Bar']);
    const hot = matrix.cells.find((cell) => cell.group === 'Reactor B' && cell.parameter === 'Temperature C')!;
    expect(hot.direction).toBe('high');
    expect(hot.z!).toBeGreaterThan(0.8);
    const cool = matrix.cells.find((cell) => cell.group === 'Reactor A' && cell.parameter === 'Temperature C')!;
    expect(cool.direction).toBe('low');
    const pressure = matrix.cells.find((cell) => cell.parameter === 'Pressure Bar')!;
    expect(Math.abs(pressure.z!)).toBeLessThan(1);
  });
});

describe('deviation and shift detection', () => {
  it('baselines deviations inside each group so a machine offset is not a spike', () => {
    const rows: Row[] = [];
    for (let index = 0; index < 10; index++) {
      rows.push(row(index, { Machine: 'A', 'Temperature C': 100 + (index % 2 ? 0.2 : -0.2) }));
      rows.push(row(10 + index, { Machine: 'B', 'Temperature C': 300 + (index % 2 ? 0.2 : -0.2) }));
    }
    rows[4]['Temperature C'] = 150;
    const scan = detectDeviations(rows, 'Temperature C', 'Machine');
    expect(scan.analyzed).toBe(20);
    expect(scan.groups).toBe(2);
    expect(scan.deviations).toHaveLength(1);
    expect(scan.deviations[0]).toMatchObject({ group: 'A', direction: 'high' });
    expect(scan.deviations[0].z).toBeGreaterThan(3.2);
  });

  it('detects a sustained second-half shift and leaves a stable group alone', () => {
    const rows: Row[] = [];
    for (let index = 0; index < 20; index++) {
      const shifted = index < 10 ? 100 + (index % 2 ? 0.1 : -0.1) : 130 + (index % 2 ? 0.1 : -0.1);
      rows.push(row(index, { Machine: 'Shifted', 'Temperature C': shifted }));
      rows.push(row(20 + index, { Machine: 'Stable', 'Temperature C': 200 + (index % 2 ? 0.1 : -0.1) }));
    }
    const shifts = detectShifts(rows, 'Temperature C', 'Machine');
    const shifted = shifts.find((entry) => entry.group === 'Shifted')!;
    expect(shifted.direction).toBe('up');
    expect(shifted.shiftSd!).toBeGreaterThan(1);
    expect(shifted.change).toBeCloseTo(30, 6);
    expect(shifts.find((entry) => entry.group === 'Stable')!.direction).toBe('stable');
    expect(detectShifts(rows, 'Temperature C', 'Machine', 100).every((entry) => entry.direction === 'stable')).toBe(true);
  });
});

describe('observed operating window', () => {
  const rows: Row[] = Array.from({ length: 20 }, (_, index) =>
    row(index, {
      'Temperature C': 10 + index,
      'Pressure Bar': 6,
      'Output kg/h': (10 + index) * 3,
    })
  );

  it('recommends the direction seen in the best-performing quarter', () => {
    const result = optimizeProcess(rows, 'Output kg/h', ['Temperature C', 'Pressure Bar', 'Output kg/h'])!;
    expect(result).not.toBeNull();
    expect(result.response).toBe('Output kg/h');
    expect(result.rowsUsed).toBe(20);
    expect(result.bestCount).toBe(5);
    expect(result.bestResponse).toBeGreaterThan(result.overallResponse);
    expect(result.factors.map((factor) => factor.name)).toEqual(['Temperature C', 'Pressure Bar']);
    const temperature = result.factors.find((factor) => factor.name === 'Temperature C')!;
    expect(temperature.recommendation).toBe('increase');
    expect(temperature.effectSd!).toBeGreaterThan(1);
    expect(temperature.windowLow).toBeCloseTo(25, 9);
    expect(temperature.windowHigh).toBeCloseTo(29, 9);
    expect(result.factors.find((factor) => factor.name === 'Pressure Bar')!.recommendation).toBe('hold');
  });

  it('flips direction when the goal is to minimise and refuses small samples', () => {
    const result = optimizeProcess(rows, 'Output kg/h', ['Temperature C'], 'minimize')!;
    expect(result.factors[0].recommendation).toBe('decrease');
    expect(optimizeProcess(rows.slice(0, 4), 'Output kg/h', ['Temperature C'])).toBeNull();
    expect(optimizeProcess(rows, 'Output kg/h', [])).toBeNull();
  });

  it('ships a deterministic process-line fixture with machine offsets', () => {
    const dataset = buildDataset('process');
    expect(dataset.name).toBe('Process Line');
    expect(dataset.rows).toHaveLength(480);
    expect(dataset.columns).toHaveLength(10);
    expect(buildDataset('process').rows).toEqual(dataset.rows);

    const average = (machine: string) => {
      const values = dataset.rows
        .filter((entry) => entry.Machine === machine)
        .map((entry) => Number(entry['Temperature C']));
      return values.reduce((total, value) => total + value, 0) / values.length;
    };
    expect(average('Reactor B') - average('Reactor A')).toBeGreaterThan(3);

    const scan = detectDeviations(dataset.rows, 'Temperature C', 'Machine');
    expect(scan.deviations.length).toBeGreaterThanOrEqual(3);
    const conditions = operatingConditions(dataset.rows, ['Temperature C', 'Pressure Bar'], 'Machine');
    expect(conditions.cells.find((cell) => cell.group === 'Reactor B' && cell.parameter === 'Temperature C')!.direction).toBe('high');
    expect(conditions.cells.find((cell) => cell.group === 'Compressor D' && cell.parameter === 'Pressure Bar')!.direction).toBe('high');
  });
});

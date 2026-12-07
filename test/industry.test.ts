import { describe, expect, it } from 'vitest';
import { SAMPLES, analysisFor, buildDataset, defaultFilters } from '../src/lib/data';
import type { Column, Dataset } from '../src/lib/types';

const production = SAMPLES.find((sample) => sample.key === 'production')!;
const dataset = buildDataset('production');

const names = (columns: Column[]) => columns.map((column) => column.name);
const roles = ['x', 'y', 'colorBy', 'sizeBy', 'panelBy'] as const;

describe('manufacturing sample', () => {
  it('ships a deterministic production line dataset', () => {
    expect(production).toBeDefined();
    const again = buildDataset('production');
    expect(dataset.name).toBe('Production Line');
    expect(dataset.rows).toHaveLength(1200);
    expect(dataset.columns).toHaveLength(18);
    expect(again.rows).toEqual(dataset.rows);
    expect(defaultFilters(again)).toEqual(defaultFilters(dataset));
  });

  it('keeps yield, defect rate, efficiency and OEE in range', () => {
    for (const row of dataset.rows) {
      const actual = Number(row['Actual Units']);
      const defective = Number(row['Defective Units']);
      const yieldPct = Number(row['Yield %']);
      const defectPct = Number(row['Defect Rate %']);
      const efficiency = Number(row['Efficiency %']);
      const availability = Number(row['Availability %']);
      const oee = Number(row['OEE %']);
      const failure = Number(row.Failure);
      expect(failure === 0 || failure === 1).toBe(true);
      expect(actual).toBeGreaterThan(0);
      expect(defective).toBeGreaterThanOrEqual(0);
      expect(defective).toBeLessThan(actual);
      expect(yieldPct).toBeGreaterThan(80);
      expect(yieldPct).toBeLessThanOrEqual(100);
      expect(defectPct).toBeGreaterThan(0);
      expect(defectPct).toBeLessThan(20);
      expect(efficiency).toBeGreaterThan(40);
      expect(efficiency).toBeLessThanOrEqual(106);
      expect(availability).toBeGreaterThan(50);
      expect(availability).toBeLessThanOrEqual(100);
      expect(oee).toBeGreaterThan(20);
      expect(oee).toBeLessThanOrEqual(100);
    }
  });

  it('records a binary failure outcome with both classes present', () => {
    const failures = dataset.rows.map((row) => Number(row.Failure));
    expect(failures.every((value) => value === 0 || value === 1)).toBe(true);
    expect(failures.some((value) => value === 0)).toBe(true);
    expect(failures.some((value) => value === 1)).toBe(true);
  });

  it('names a defect type on every defective order', () => {
    for (const row of dataset.rows) {
      const defective = Number(row['Defective Units']);
      if (defective === 0) expect(row['Defect Type']).toBe('None');
      else expect(row['Defect Type']).not.toBe('None');
    }
  });
});

describe('manufacturing pages', () => {
  const pages = analysisFor(dataset as Dataset);
  const vizzes = pages.flatMap((page) => page.vizzes);
  const known = new Set(names(dataset.columns));

  it('authors production, quality and equipment pages', () => {
    expect(pages.map((page) => page.title)).toEqual(['Production performance', 'Quality', 'Equipment & efficiency']);
    expect(vizzes.length).toBeGreaterThanOrEqual(18);
  });

  it('only references columns the dataset has', () => {
    for (const spec of vizzes) {
      for (const role of roles) {
        const column = spec[role];
        if (column) expect(known.has(column), `${spec.title} ${role}=${column}`).toBe(true);
      }
      for (const column of spec.drillPath ?? []) expect(known.has(column)).toBe(true);
    }
  });

  it('covers quality, downtime, efficiency and monitoring', () => {
    const types = vizzes.map((spec) => spec.type);
    expect(types).toContain('pareto');
    expect(types).toContain('waterfall');
    expect(types).toContain('box');
    expect(types).toContain('trellis');
    const quality = pages.find((page) => page.title === 'Quality')!;
    expect(quality.text).toContain('p-chart');
    expect(vizzes.some((spec) => spec.y === 'Defect Rate %')).toBe(true);
    expect(vizzes.some((spec) => spec.y === 'Defect Type')).toBe(false);
    expect(vizzes.some((spec) => spec.y === 'Downtime Min')).toBe(true);
    expect(vizzes.some((spec) => spec.y === 'OEE %')).toBe(true);
  });

  it('keeps every numeric and date role reachable from a default filter', () => {
    const filters = defaultFilters(dataset);
    const types = new Map(dataset.columns.map((column) => [column.name, column.type]));
    for (const spec of vizzes) {
      for (const role of ['x', 'y', 'sizeBy'] as const) {
        const column = spec[role];
        // High-cardinality identifiers are filtered through expressions instead.
        if (column && types.get(column) !== 'string') {
          expect(filters[column], `${spec.title} ${role}`).toBeDefined();
        }
      }
    }
  });
});

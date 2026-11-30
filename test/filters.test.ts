import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  applyFilters,
  buildDataset,
  defaultFilters,
  reconcileFilters,
} from '../src/lib/data';
import type { Dataset, FilterMap } from '../src/lib/types';

const dataset = buildDataset('retail');

describe('dataset and filters', () => {
  it('builds a deterministic retail sample', () => {
    expect(dataset.name).toBe('Retail Sales');
    expect(dataset.rows).toHaveLength(950);
    expect(dataset.columns.length).toBe(19);
    expect(buildDataset('retail').rows[0]['Order ID']).toBe(dataset.rows[0]['Order ID']);
  });

  it('derives default filters for value, range and date columns', () => {
    const filters = defaultFilters(dataset);
    expect(filters.Region.kind).toBe('values');
    expect(filters.Sales.kind).toBe('range');
    expect(filters['Order Date'].kind).toBe('date');
    expect(activeFilterCount(filters, dataset)).toBe(0);
  });

  it('keeps missing values under default filters and drops them once narrowed', () => {
    const sparse: Dataset = {
      name: 'Sparse',
      columns: [
        { name: 'Key', type: 'string' },
        { name: 'Value', type: 'number' },
        { name: 'When', type: 'date' },
      ],
      rows: [
        { __id: 0, Key: 'a', Value: 10, When: '2024-01-01' },
        { __id: 1, Key: 'b', Value: 20, When: '2024-06-01' },
        { __id: 2, Key: 'c', Value: null, When: null },
      ],
    };
    const filters = defaultFilters(sparse);
    expect((filters.Value as { min: number }).min).toBe(10);
    expect(applyFilters(sparse.rows, filters)).toHaveLength(3);
    expect(activeFilterCount(filters, sparse)).toBe(0);

    const narrowed: FilterMap = {
      Value: { kind: 'range', min: 10, max: 20, includeNull: false },
      When: { kind: 'date', from: '2024-01-01', to: '2024-12-31', includeEmpty: false },
    };
    expect(applyFilters(sparse.rows, narrowed).map((row) => row.Key)).toEqual(['a', 'b']);
  });

  it('applies categorical, numeric and date filters together', () => {
    const filters: FilterMap = {
      Region: { kind: 'values', values: ['East'] },
      Sales: { kind: 'range', min: 0, max: 1000 },
      'Order Date': { kind: 'date', from: '2024-01-01', to: '2024-12-31' },
    };
    const filtered = applyFilters(dataset.rows, filters);
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((row) => row.Region === 'East')).toBe(true);
    expect(filtered.every((row) => Number(row.Sales) <= 1000)).toBe(true);
    expect(filtered.every((row) => String(row['Order Date']).slice(0, 10) >= '2024-01-01')).toBe(true);
    expect(filtered.every((row) => String(row['Order Date']).slice(0, 10) <= '2024-12-31')).toBe(true);
  });

  it('counts only filters that differ from the defaults', () => {
    const defaults = defaultFilters(dataset);
    expect(activeFilterCount({ ...defaults, Region: { kind: 'values', values: ['East'] } }, dataset)).toBe(1);
    expect(activeFilterCount({ ...defaults, Sales: { kind: 'range', min: 0, max: 100 } }, dataset)).toBe(1);
  });

  it('keeps valid filters when the dataset changes shape', () => {
    const next = buildDataset('banking');
    const reconciled = reconcileFilters(next, defaultFilters(dataset));
    expect(Object.keys(reconciled).length).toBeGreaterThan(0);
    expect(reconciled.Branch?.kind).toBe('values');
    expect(reconciled['Total Value']?.kind).toBe('range');
  });
});

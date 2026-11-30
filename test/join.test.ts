import { describe, expect, it } from 'vitest';
import { applyFilters, defaultFilters } from '../src/lib/data';
import { hierarchyLevels, joinDatasets, normalizeKey, type JoinType } from '../src/lib/join';
import type { Dataset } from '../src/lib/types';

const sales: Dataset = {
  name: 'Sales',
  columns: [
    { name: 'Order', type: 'string' },
    { name: 'Region', type: 'string' },
    { name: 'Sales', type: 'number' },
  ],
  rows: [
    { __id: 0, Order: 'A-1', Region: 'East', Sales: 100 },
    { __id: 1, Order: 'A-2', Region: 'West', Sales: 200 },
    { __id: 2, Order: 'A-3', Region: 'East', Sales: 300 },
    { __id: 3, Order: 'A-4', Region: 'Central', Sales: 400 },
  ],
};

const regions: Dataset = {
  name: 'Regions',
  columns: [
    { name: 'Region', type: 'string' },
    { name: 'Manager', type: 'string' },
    { name: 'Target', type: 'number' },
  ],
  rows: [
    { __id: 0, Region: 'East', Manager: 'Alice', Target: 500 },
    { __id: 1, Region: 'West', Manager: 'Bob', Target: 300 },
    { __id: 2, Region: 'North', Manager: 'Nina', Target: 150 },
  ],
};

const join = (type: JoinType, left: Dataset = sales, right: Dataset = regions, leftKey = 'Region', rightKey = 'Region') =>
  joinDatasets(left, right, { type, leftKey, rightKey });

describe('join engine', () => {
  it('normalizes keys across case, surrounding space and number/string forms', () => {
    expect(normalizeKey(' East ')).toBe('east');
    expect(normalizeKey(1)).toBe(normalizeKey('1'));
    expect(normalizeKey(null)).toBe('');
    const trimmed = joinDatasets(
      { ...sales, rows: [{ __id: 0, Order: 'X', Region: ' east ', Sales: 10 }] },
      { ...regions, rows: [{ __id: 0, Region: 'EAST', Manager: 'Alice', Target: 1 }] },
      { type: 'inner', leftKey: 'Region', rightKey: 'Region' }
    );
    expect(trimmed.rows).toHaveLength(1);
    expect(trimmed.rows[0].Manager).toBe('Alice');
  });

  it('inner join keeps only matching rows and reports both sides', () => {
    const result = join('inner');
    expect(result.rows).toHaveLength(3);
    expect(result.rows.every((row) => row.Region !== 'Central')).toBe(true);
    expect(result.columns.map((column) => column.name)).toEqual(['Order', 'Region', 'Sales', 'Manager', 'Target']);
    expect(result.stats).toMatchObject({ leftRows: 4, rightRows: 3, matchedLeft: 3, unmatchedLeft: 1, unmatchedRight: 1, matchedPairs: 3 });
    expect(result.warnings.join(' ')).toContain('dropped 1 unmatched left');
    expect(result.dataset.joins).toEqual([
      { source: 'Regions', type: 'inner', leftKey: 'Region', rightKey: 'Region', leftRows: 4, rightRows: 3, resultRows: 3 },
    ]);
  });

  it('left join keeps every left row and leaves the reference columns empty', () => {
    const result = join('left');
    expect(result.rows).toHaveLength(4);
    const central = result.rows.find((row) => row.Region === 'Central')!;
    expect(central.Order).toBe('A-4');
    expect(central.Manager).toBeNull();
    expect(result.rows.find((row) => row.Region === 'North')).toBeUndefined();
    expect(result.stats.unmatchedLeft).toBe(1);
  });

  it('right join keeps every reference row and drops unmatched left rows', () => {
    const right = join('right');
    expect(right.rows).toHaveLength(4);
    expect(right.rows.find((row) => row.Region === 'Central')).toBeUndefined();
    const north = right.rows.find((row) => row.Region === 'North')!;
    expect(north.Order).toBeNull();
    expect(north.Sales).toBeNull();
    expect(north.Manager).toBe('Nina');
    expect(right.stats).toMatchObject({ matchedLeft: 3, unmatchedLeft: 1, unmatchedRight: 1, matchedPairs: 4 });
    expect(right.warnings).toEqual([]);
    expect(right.dataset.joins?.[0]).toMatchObject({ type: 'right', resultRows: 4 });
    expect(right.unmatchedSamples.map((entry) => entry.side)).toEqual(['right']);
  });

  it('full join keeps unmatched rows from both sides in left order then right order', () => {
    const full = join('full');
    expect(full.rows).toHaveLength(5);
    expect(full.rows.map((row) => row.Order)).toEqual(['A-1', 'A-2', 'A-3', 'A-4', null]);
    expect(full.rows.map((row) => row.Region)).toEqual(['East', 'West', 'East', 'Central', 'North']);
    expect(full.stats).toMatchObject({ leftRows: 4, rightRows: 3, matchedLeft: 3, unmatchedLeft: 1, unmatchedRight: 1, matchedPairs: 5 });
    expect(full.warnings).toEqual([]);
    expect(full.dataset.joins?.[0]).toMatchObject({ type: 'full', resultRows: 5 });
    expect(full.unmatchedSamples.map((entry) => entry.side)).toEqual(['left', 'right']);
    expect(full.unmatchedSamples[0].row.Region).toBe('Central');
    expect(full.unmatchedSamples[0].row.Manager).toBeNull();
    expect(full.unmatchedSamples[1].row.Region).toBe('North');
    expect(full.unmatchedSamples[1].row.Order).toBeNull();
    expect(full.unmatchedSamples[1].row.Manager).toBe('Nina');
  });

  it('only the kept side produces unmatched preview samples', () => {
    expect(join('inner').unmatchedSamples).toEqual([]);
    expect(join('left').unmatchedSamples.map((entry) => entry.side)).toEqual(['left']);
  });

  it('carries the reference key into the left key column on unmatched right rows', () => {
    const result = join('right', sales, {
      name: 'Managers',
      columns: [
        { name: 'Territory', type: 'string' },
        { name: 'Manager', type: 'string' },
      ],
      rows: [
        { __id: 0, Territory: 'East', Manager: 'Alice' },
        { __id: 1, Territory: 'South', Manager: 'Sana' },
      ],
    }, 'Region', 'Territory');
    expect(result.columns.map((column) => column.name)).toEqual(['Order', 'Region', 'Sales', 'Manager']);
    expect(result.rows).toHaveLength(3);
    const south = result.rows.find((row) => row.Region === 'South')!;
    expect(south.Order).toBeNull();
    expect(south.Sales).toBeNull();
    expect(south.Manager).toBe('Sana');
  });

  it('default filters keep rows that a right or full join leaves blank on the left', () => {
    const right = join('right');
    expect(applyFilters(right.rows, defaultFilters(right.dataset))).toHaveLength(right.rows.length);
    const full = join('full');
    expect(applyFilters(full.rows, defaultFilters(full.dataset))).toHaveLength(full.rows.length);
  });

  it('expands matching rows when the reference key repeats', () => {
    const doubled = joinDatasets(sales, {
      ...regions,
      rows: [
        { __id: 0, Region: 'West', Manager: 'Bob', Target: 300 },
        { __id: 1, Region: 'West', Manager: 'Bea', Target: 120 },
      ],
    }, { type: 'left', leftKey: 'Region', rightKey: 'Region' });
    expect(doubled.rows.filter((row) => row.Region === 'West')).toHaveLength(2);
    expect(doubled.stats.duplicateRightKeys).toBe(1);
    expect(doubled.warnings.join(' ')).toContain('repeat');
  });

  it('suffixes clashing column names instead of overwriting measures', () => {
    const result = join('left', sales, { ...regions, name: 'Budget', columns: [...regions.columns, { name: 'Sales', type: 'number' }], rows: regions.rows.map((row) => ({ ...row, Sales: 1 })) });
    expect(result.columns.map((column) => column.name)).toEqual(['Order', 'Region', 'Sales', 'Manager', 'Target', 'Sales (2)']);
    expect(result.renamed).toEqual([{ from: 'Sales', to: 'Sales (2)' }]);
    const east = result.rows.find((row) => row.Order === 'A-1')!;
    expect(east.Sales).toBe(100);
    expect(east['Sales (2)']).toBe(1);
  });

  it('joins on differently named keys without carrying the reference key twice', () => {
    const result = join('inner', sales, {
      name: 'Managers',
      columns: [
        { name: 'Territory', type: 'string' },
        { name: 'Manager', type: 'string' },
      ],
      rows: [
        { __id: 0, Territory: 'East', Manager: 'Alice' },
      ],
    }, 'Region', 'Territory');
    expect(result.rows).toHaveLength(2);
    expect(result.columns.map((column) => column.name)).toEqual(['Order', 'Region', 'Sales', 'Manager']);
  });

  it('rejects unknown keys and filters hierarchy columns to those present', () => {
    expect(() => join('inner', sales, regions, 'Nope', 'Region')).toThrow(/no column named "Nope"/);
    expect(() => join('inner', sales, regions, 'Region', 'Nope')).toThrow(/no column named "Nope"/);
    expect(hierarchyLevels(sales.columns, ['Region', 'Missing'])).toEqual(['Region']);
  });
});

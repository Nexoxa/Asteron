import { describe, expect, it } from 'vitest';
import { applyTransformOps, transformDetail } from '../src/lib/transform';
import type { Dataset } from '../src/lib/types';

function table(): Dataset {
  return {
    name: 'Orders',
    columns: [
      { name: 'Order', type: 'string' },
      { name: 'Region', type: 'string' },
      { name: 'Amount', type: 'number' },
      { name: 'Date', type: 'string' },
    ],
    rows: [
      { __id: 0, Order: 'A-01', Region: 'North', Amount: 10, Date: '2024-03-08' },
      { __id: 1, Order: 'B-02', Region: 'South', Amount: 30, Date: '2024-01-31' },
      { __id: 2, Order: 'A-03', Region: 'North', Amount: 20, Date: '2024-02-15' },
    ],
  };
}

const names = (dataset: Dataset) => dataset.columns.map((column) => column.name);

describe('data transformation', () => {
  it('renames a column and keeps the values', () => {
    const result = applyTransformOps(table(), [{ op: 'rename', column: 'Amount', name: 'Sales' }]);
    expect(names(result.dataset)).toEqual(['Order', 'Region', 'Sales', 'Date']);
    expect(result.dataset.rows[0].Sales).toBe(10);
    expect(result.dataset.rows[0].Amount).toBeUndefined();
    expect(names(table())).toEqual(['Order', 'Region', 'Amount', 'Date']);
  });

  it('splits a column by a delimiter and combines columns', () => {
    const split = applyTransformOps(table(), [{ op: 'split', column: 'Order', separator: '-', names: ['Prefix', 'Number'] }]);
    expect(names(split.dataset)).toContain('Prefix');
    expect(split.dataset.rows[1].Prefix).toBe('B');
    expect(split.dataset.rows[1].Number).toBe('02');
    const combined = applyTransformOps(table(), [{ op: 'combine', columns: ['Region', 'Order'], separator: ' · ', name: 'Label' }]);
    expect(combined.dataset.rows[2].Label).toBe('North · A-03');
  });

  it('creates a conditional column and a mathematical one', () => {
    const flagged = applyTransformOps(table(), [
      { op: 'conditional', name: 'Size', column: 'Amount', operator: 'gt', value: '15', then: 'Large', else: 'Small' },
      { op: 'math', column: 'Amount', formula: 'multiply', value: '2', name: 'Double' },
    ]);
    expect(flagged.dataset.rows.map((row) => row.Size)).toEqual(['Small', 'Large', 'Large']);
    expect(flagged.dataset.rows.map((row) => row.Double)).toEqual([20, 60, 40]);
  });

  it('clamps month and year steps to the end of the target month', () => {
    const edges: Dataset = {
      name: 'Edges',
      columns: [{ name: 'Date', type: 'string' }],
      rows: [
        { __id: 0, Date: '2024-01-31' },
        { __id: 1, Date: '2024-02-29' },
      ],
    };
    const months = applyTransformOps(edges, [{ op: 'date', column: 'Date', unit: 'months', amount: 1, name: 'Next' }]);
    expect(months.dataset.rows.map((row) => row.Next)).toEqual(['2024-02-29', '2024-03-29']);
    const years = applyTransformOps(edges, [{ op: 'date', column: 'Date', unit: 'years', amount: 1, name: 'Next' }]);
    expect(years.dataset.rows.map((row) => row.Next)).toEqual(['2025-01-31', '2025-02-28']);
  });

  it('types an unpivoted value column from the columns it reads', () => {
    const numeric = applyTransformOps(table(), [{ op: 'unpivot', columns: ['Amount'], name: 'Field', valueName: 'Value' }]);
    expect(numeric.dataset.columns.find((column) => column.name === 'Value')?.type).toBe('number');
    expect(numeric.dataset.rows[0].Value).toBe(10);
    const mixed = applyTransformOps(table(), [
      { op: 'unpivot', columns: ['Amount', 'Date'], name: 'Field', valueName: 'Value' },
    ]);
    expect(mixed.dataset.columns.find((column) => column.name === 'Value')?.type).toBe('string');
    expect(mixed.dataset.rows[0].Value).toBe('10');
  });

  it('appends a reference table by aligning columns by name', () => {
    const targets: Dataset = {
      name: 'Targets',
      columns: [
        { name: 'Region', type: 'string' },
        { name: 'Amount', type: 'string' },
        { name: 'Target', type: 'number' },
      ],
      rows: [{ __id: 0, Region: 'West', Amount: '99', Target: 50 }],
    };
    const result = applyTransformOps(table(), [{ op: 'append', table: 'Targets' }], [targets]);
    expect(result.dataset.rows).toHaveLength(4);
    expect(names(result.dataset)).toEqual(['Order', 'Region', 'Amount', 'Date', 'Target']);
    expect(result.dataset.rows[0].Target).toBeNull();
    expect(result.dataset.rows[3]).toMatchObject({ Region: 'West', Amount: '99', Target: 50, Order: null });
    // The shared Amount column has two declared types, so it becomes text.
    expect(result.dataset.columns.find((column) => column.name === 'Amount')?.type).toBe('string');
    expect(result.dataset.rows[1].Amount).toBe('30');
    expect(result.dataset.transforms?.[0]).toMatchObject({ op: 'append', table: 'Targets' });
    const missingTable = applyTransformOps(table(), [{ op: 'append', table: 'Missing' }], [targets]);
    expect(missingTable.dataset.rows).toHaveLength(3);
  });

  it('applies string and date transformations', () => {
    const result = applyTransformOps(table(), [
      { op: 'string', column: 'Region', formula: 'upper', name: 'Region upper' },
      { op: 'string', column: 'Order', formula: 'substring', start: 1, length: 1, name: 'Prefix' },
      { op: 'date', column: 'Date', unit: 'months', amount: 1, name: 'Next month' },
    ]);
    expect(result.dataset.rows[0]['Region upper']).toBe('NORTH');
    expect(result.dataset.rows[1].Prefix).toBe('B');
    expect(result.dataset.rows[0]['Next month']).toBe('2024-04-08');
    expect(result.dataset.rows[2]['Next month']).toBe('2024-03-15');
  });

  it('groups and aggregates rows into one row per group', () => {
    const result = applyTransformOps(table(), [
      { op: 'group', by: ['Region'], aggregations: [{ column: 'Amount', agg: 'sum' }, { column: 'Order', agg: 'count' }] },
    ]);
    expect(names(result.dataset)).toEqual(['Region', 'Sum of Amount', 'Count of Order']);
    expect(result.dataset.rows).toHaveLength(2);
    expect(result.dataset.rows.find((row) => row.Region === 'North')).toMatchObject({
      'Sum of Amount': 30,
      'Count of Order': 2,
    });
  });

  it('sorts rows in both directions', () => {
    const asc = applyTransformOps(table(), [{ op: 'sort', column: 'Amount', direction: 'asc' }]);
    expect(asc.dataset.rows.map((row) => row.Amount)).toEqual([10, 20, 30]);
    const desc = applyTransformOps(table(), [{ op: 'sort', column: 'Region', direction: 'desc' }]);
    expect(desc.dataset.rows.map((row) => row.Region)).toEqual(['South', 'North', 'North']);
  });

  it('pivots rows into columns and back', () => {
    const pivot = applyTransformOps(table(), [
      { op: 'pivot', index: ['Region'], column: 'Order', value: 'Amount', agg: 'sum' },
    ]);
    expect(names(pivot.dataset).slice(1)).toEqual(['A-01', 'B-02', 'A-03']);
    expect(pivot.dataset.rows.find((row) => row.Region === 'North')).toMatchObject({ 'A-01': 10, 'A-03': 20 });
    const unpivot = applyTransformOps(table(), [
      { op: 'unpivot', columns: ['Amount'], name: 'Field', valueName: 'Value' },
    ]);
    expect(names(unpivot.dataset)).toEqual(['Order', 'Region', 'Date', 'Field', 'Value']);
    expect(unpivot.dataset.rows).toHaveLength(3);
    expect(unpivot.dataset.rows[0]).toMatchObject({ Field: 'Amount', Value: 10 });
    expect(unpivot.dataset.columns.find((column) => column.name === 'Value')?.type).toBe('number');
  });

  it('records every step, names repeated steps uniquely and never mutates the source', () => {
    const source = table();
    const before = JSON.stringify(source);
    const result = applyTransformOps(source, [
      { op: 'math', column: 'Amount', formula: 'add', value: '1', name: 'Adjusted' },
      { op: 'math', column: 'Amount', formula: 'add', value: '1', name: 'Adjusted' },
    ]);
    expect(JSON.stringify(source)).toBe(before);
    expect(names(result.dataset)).toContain('Adjusted');
    expect(names(result.dataset)).toContain('Adjusted (prepared)');
    expect(result.dataset.transforms).toHaveLength(2);
    expect(transformDetail(result.dataset.transforms![0])).toBe('Amount add 1 → Adjusted');
    expect(transformDetail({ op: 'group', by: ['Region'], aggregations: [{ column: 'Amount', agg: 'sum' }] })).toBe(
      'by Region · sum Amount'
    );
  });
});

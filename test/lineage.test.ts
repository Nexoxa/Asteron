import { describe, expect, it } from 'vitest';
import { buildLineage, lineageSummary } from '../src/lib/lineage';
import type { Dataset } from '../src/lib/types';

const dataset: Dataset = {
  name: 'Orders',
  columns: [
    { name: 'Sales', type: 'number' },
    { name: 'Margin', type: 'number', calculated: true, formula: 'Profit / Sales' },
    { name: 'Band', type: 'string', calculated: true },
  ],
  rows: [{ Sales: 10, Margin: 0.2, Band: 'low' }, { Sales: 20, Margin: 0.4, Band: 'high' }, { Sales: 30, Margin: 0.1, Band: 'low' }],
};

describe('preparation lineage', () => {
  it('starts at the source and lists calculated columns in order', () => {
    const lineage = buildLineage(dataset);
    expect(lineage.steps).toHaveLength(3);
    expect(lineage.steps[0]).toMatchObject({ id: 'source', kind: 'source', label: 'Orders' });
    expect(lineage.steps[0].detail).toBe('3 rows · 1 source column');
    expect(lineage.steps[1]).toMatchObject({ id: 'column:Margin', kind: 'column', label: 'Margin' });
    expect(lineage.steps[1].detail).toBe('number column · Profit / Sales');
    expect(lineage.steps[2].detail).toBe('string column');
  });

  it('records joins between the source and the calculated columns', () => {
    const joined: Dataset = {
      ...dataset,
      joins: [{ source: 'Regions', type: 'left', leftKey: 'Region', rightKey: 'Region', leftRows: 950, rightRows: 3, resultRows: 950 }],
    };
    const lineage = buildLineage(joined);
    expect(lineage.steps).toHaveLength(4);
    expect(lineage.steps[1]).toMatchObject({ id: 'join:0:Regions', kind: 'join', label: 'Join · Regions' });
    expect(lineage.steps[1].detail).toBe('left join on Region → Region · 950 + 3 rows → 950');
    expect(lineage.steps[2].kind).toBe('column');
  });

  it('appends an active-filter step only when filters are applied', () => {
    expect(buildLineage(dataset).steps.some((step) => step.kind === 'filter')).toBe(false);
    const filtered = buildLineage(dataset, 2);
    expect(filtered.steps).toHaveLength(4);
    expect(filtered.steps[3]).toMatchObject({ kind: 'filter', label: '2 active filters' });
    expect(buildLineage(dataset, 1).steps[3].label).toBe('1 active filter');
  });

  it('reports totals and a one-line summary', () => {
    const lineage = buildLineage(dataset, 1);
    expect(lineage).toMatchObject({ source: 'Orders', rows: 3, columns: 3, calculated: 2, filterCount: 1 });
    expect(lineageSummary(lineage)).toBe('Orders · 3 rows · 2 calculated columns · 1 filter');
    expect(lineageSummary(buildLineage({ name: 'Raw', columns: [], rows: [] }))).toBe('Raw · 0 rows');
    const plain = buildLineage({
      name: 'Flat',
      columns: [{ name: 'a', type: 'number' }, { name: 'b', type: 'string' }],
      rows: [{ a: 1, b: 'x' }],
    });
    expect(plain.steps[0].detail).toBe('1 rows · 2 source columns');
  });
});

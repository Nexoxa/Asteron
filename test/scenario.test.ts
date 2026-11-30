import { describe, expect, it } from 'vitest';
import {
  aggregateKpi,
  compareByGroup,
  countAbove,
  delta,
  deltaPct,
  scenarioKpis,
} from '../src/lib/scenario';
import type { Row } from '../src/lib/types';

const rows: Row[] = [
  { category: 'A', sales: 100, profit: 20 },
  { category: 'A', sales: 200, profit: 40 },
  { category: 'B', sales: 300, profit: null },
  { category: 'B', sales: 400, profit: 80 },
];

const sales = { column: 'sales', aggregation: 'sum' as const };
const profit = { column: 'profit', aggregation: 'sum' as const };

describe('scenario adjustments', () => {
  it('multiplies and offsets only the selected driver column', () => {
    const result = scenarioKpis(rows, sales, { column: 'sales', op: 'multiply', amount: 1.1 }, { column: 'sales', op: 'add', amount: 50 });
    expect(result.base).toBe(1000);
    expect(result.a).toBeCloseTo(1100, 9);
    expect(result.b).toBe(1200);
  });

  it('leaves another KPI column untouched when the driver differs', () => {
    const result = aggregateKpi(rows, profit, { column: 'sales', op: 'multiply', amount: 2 });
    expect(result).toBe(140);
  });

  it('adjusts the KPI itself when driver and KPI are the same column', () => {
    const result = aggregateKpi(rows, profit, { column: 'profit', op: 'multiply', amount: 2 });
    expect(result).toBe(280);
  });

  it('skips blanks and reports count separately', () => {
    expect(aggregateKpi(rows, profit, null)).toBe(140);
    expect(aggregateKpi(rows, { ...profit, aggregation: 'count' }, null)).toBe(3);
    expect(aggregateKpi([], sales, null)).toBeNull();
  });

  it('supports mean, min and max', () => {
    expect(aggregateKpi(rows, { ...profit, aggregation: 'mean' }, null)).toBeCloseTo(140 / 3, 9);
    expect(aggregateKpi(rows, { ...profit, aggregation: 'min' }, null)).toBe(20);
    expect(aggregateKpi(rows, { ...profit, aggregation: 'max' }, null)).toBe(80);
  });

  it('counts rows above a threshold under each scenario', () => {
    expect(countAbove(rows, sales, 250, null)).toBe(2);
    expect(countAbove(rows, sales, 250, { column: 'sales', op: 'add', amount: 100 })).toBe(3);
    expect(countAbove(rows, sales, 250, { column: 'sales', op: 'multiply', amount: 0.5 })).toBe(0);
  });
});

describe('scenario comparison', () => {
  it('compares scenarios per group and orders by base value', () => {
    const groups = compareByGroup(rows, 'category', sales, { column: 'sales', op: 'multiply', amount: 1.5 }, null);
    expect(groups.map((entry) => entry.group)).toEqual(['B', 'A']);
    expect(groups[0]).toMatchObject({ group: 'B', base: 700, a: 1050, b: null });
    expect(groups[1].a).toBeCloseTo(450, 9);
  });

  it('reports absolute and percentage deltas', () => {
    expect(delta(100, 110)).toBe(10);
    expect(deltaPct(100, 110)).toBe(10);
    expect(deltaPct(0, 10)).toBeNull();
    expect(delta(null, 10)).toBeNull();
  });
});

import type { Row } from './types';

/**
 * Deterministic what-if evaluation.
 *
 * A scenario changes one numeric input column by a multiplier or offset. The
 * KPI is then aggregated over the same filtered rows, either on the changed
 * driver itself or on another numeric column. Nothing is written back to the
 * dataset; the comparison is a pure projection so it can be recomputed on
 * every edit and reset without touching source data.
 */

export type ScenarioOp = 'multiply' | 'add';
export type ScenarioSpec = { column: string; op: ScenarioOp; amount: number };
export type KpiAggregation = 'sum' | 'mean' | 'count' | 'min' | 'max';
export type KpiSpec = { column: string; aggregation: KpiAggregation };

export function scenarioNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function adjustedValue(row: Row, column: string, scenario: ScenarioSpec | null): number | null {
  const raw = scenarioNumber(row[column]);
  if (raw === null) return null;
  if (!scenario || scenario.column !== column || !Number.isFinite(scenario.amount)) return raw;
  return scenario.op === 'multiply' ? raw * scenario.amount : raw + scenario.amount;
}

export function kpiValues(rows: Row[], kpi: KpiSpec, scenario: ScenarioSpec | null): number[] {
  const values: number[] = [];
  for (const row of rows) {
    const value = adjustedValue(row, kpi.column, scenario);
    if (value !== null) values.push(value);
  }
  return values;
}

export function aggregateKpi(rows: Row[], kpi: KpiSpec, scenario: ScenarioSpec | null = null): number | null {
  const values = kpiValues(rows, kpi, scenario);
  if (kpi.aggregation === 'count') return values.length;
  if (!values.length) return null;
  if (kpi.aggregation === 'sum') return values.reduce((sum, value) => sum + value, 0);
  if (kpi.aggregation === 'mean') return values.reduce((sum, value) => sum + value, 0) / values.length;
  if (kpi.aggregation === 'min') return Math.min(...values);
  return Math.max(...values);
}

export function countAbove(rows: Row[], kpi: KpiSpec, threshold: number, scenario: ScenarioSpec | null = null): number {
  if (!Number.isFinite(threshold)) return 0;
  return kpiValues(rows, kpi, scenario).filter((value) => value > threshold).length;
}

export type ScenarioKpis = { base: number | null; a: number | null; b: number | null };

export function scenarioKpis(rows: Row[], kpi: KpiSpec, a: ScenarioSpec, b: ScenarioSpec | null): ScenarioKpis {
  return {
    base: aggregateKpi(rows, kpi, null),
    a: aggregateKpi(rows, kpi, a),
    b: b ? aggregateKpi(rows, kpi, b) : null,
  };
}

export type GroupComparison = { group: string; base: number | null; a: number | null; b: number | null };

/** Compare scenarios per category, ordered by the base value, largest first. */
export function compareByGroup(
  rows: Row[],
  dimension: string,
  kpi: KpiSpec,
  a: ScenarioSpec,
  b: ScenarioSpec | null,
  limit = 10
): GroupComparison[] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const raw = row[dimension];
    const key = raw === null || raw === undefined || raw === '' ? '(empty)' : String(raw);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  return Array.from(groups.entries())
    .map(([group, groupRows]) => ({
      group,
      base: aggregateKpi(groupRows, kpi, null),
      a: aggregateKpi(groupRows, kpi, a),
      b: b ? aggregateKpi(groupRows, kpi, b) : null,
    }))
    .sort((left, right) => Math.abs(right.base ?? 0) - Math.abs(left.base ?? 0) || left.group.localeCompare(right.group))
    .slice(0, limit);
}

export function delta(base: number | null, value: number | null): number | null {
  if (base === null || value === null) return null;
  return value - base;
}

export function deltaPct(base: number | null, value: number | null): number | null {
  if (base === null || value === null || base === 0) return null;
  return ((value - base) / Math.abs(base)) * 100;
}

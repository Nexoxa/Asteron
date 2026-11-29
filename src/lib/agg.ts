import type { Agg, Column, Row } from './types';
import { median } from './scale';
import { stdDev, variance } from './stats';

export function isNumericColumn(cols: Column[], name?: string): boolean {
  if (!name) return false;
  return cols.find((c) => c.name === name)?.type === 'number';
}

export function sum(rows: Row[], col: string): number {
  let s = 0;
  for (const r of rows) {
    const v = Number(r[col]);
    if (Number.isFinite(v)) s += v;
  }
  return s;
}

export function aggValue(rows: Row[], col: string | undefined, agg: Agg = 'sum'): number {
  if (agg === 'count') return rows.length;
  if (!col) return rows.length;
  if (agg === 'distinct') {
    const set = new Set<string>();
    for (const r of rows) set.add(String(r[col]));
    return set.size;
  }
  const nums: number[] = [];
  for (const r of rows) {
    const v = Number(r[col]);
    if (Number.isFinite(v)) nums.push(v);
  }
  if (!nums.length) return 0;
  switch (agg) {
    case 'sum':
      return nums.reduce((a, b) => a + b, 0);
    case 'avg':
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    case 'min':
      return Math.min(...nums);
    case 'max':
      return Math.max(...nums);
    case 'median':
      return median(nums);
    case 'stdev':
      return stdDev(nums);
    case 'var':
      return variance(nums);
    default:
      return nums.reduce((a, b) => a + b, 0);
  }
}

export function uniqueValues(rows: Row[], col: string): string[] {
  const set = new Set<string>();
  for (const r of rows) {
    const v = r[col];
    if (v !== null && v !== undefined && v !== '') set.add(String(v));
  }
  return Array.from(set);
}

export function groupKeys(rows: Row[], cols: (string | undefined | null)[]): string[] {
  const keys = cols.filter(Boolean) as string[];
  if (!keys.length) return ['All'];
  const set = new Set<string>();
  for (const r of rows) {
    set.add(keys.map((k) => formatKey(r[k])).join('\u0001'));
  }
  return Array.from(set);
}

export function formatKey(v: any): string {
  if (v === null || v === undefined || v === '') return '(empty)';
  return String(v);
}

export function niceLabel(keys: string[]): string[] {
  return keys.map((k) => k.split('\u0001').join(' / '));
}

export type Pivot = {
  rowKeys: string[];
  colKeys: string[];
  rowLabels: string[];
  colLabels: string[];
  cells: Record<string, Record<string, number>>;
  rowTotals: Record<string, number>;
  colTotals: Record<string, number>;
  grand: number;
};

export function pivot(
  rows: Row[],
  rowCol: string | undefined,
  colCol: string | undefined,
  valueCol: string | undefined,
  agg: Agg = 'sum'
): Pivot {
  const rowMap = new Map<string, Row[]>();
  const colMap = new Map<string, Row[]>();
  const cellMap = new Map<string, Map<string, Row[]>>();
  const cols = colCol ? [colCol] : [];

  for (const r of rows) {
    const rk = rowCol ? formatKey(r[rowCol]) : 'All';
    const ck = cols.length ? formatKey(r[colCol!]) : 'All';
    if (!rowMap.has(rk)) rowMap.set(rk, []);
    rowMap.get(rk)!.push(r);
    if (!colMap.has(ck)) colMap.set(ck, []);
    colMap.get(ck)!.push(r);
    if (!cellMap.has(rk)) cellMap.set(rk, new Map());
    const inner = cellMap.get(rk)!;
    if (!inner.has(ck)) inner.set(ck, []);
    inner.get(ck)!.push(r);
    void agg;
  }

  const rowKeys = Array.from(rowMap.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const colKeys = Array.from(colMap.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const cells: Record<string, Record<string, number>> = {};
  const rowTotals: Record<string, number> = {};
  const colTotals: Record<string, number> = {};
  for (const rk of rowKeys) {
    cells[rk] = {};
    rowTotals[rk] = aggValue(rowMap.get(rk)!, valueCol, agg);
    for (const ck of colKeys) {
      const set = cellMap.get(rk)?.get(ck);
      cells[rk][ck] = set ? aggValue(set, valueCol, agg) : 0;
    }
  }
  for (const ck of colKeys) colTotals[ck] = aggValue(colMap.get(ck)!, valueCol, agg);
  return {
    rowKeys,
    colKeys,
    rowLabels: rowKeys,
    colLabels: colKeys,
    cells,
    rowTotals,
    colTotals,
    grand: aggValue(rows, valueCol, agg),
  };
}

export function numericColumns(cols: Column[]): string[] {
  return cols.filter((c) => c.type === 'number').map((c) => c.name);
}

export function dimensionColumns(cols: Column[]): string[] {
  return cols.filter((c) => c.type !== 'number').map((c) => c.name);
}

export function histogram(values: number[], binCount = 10): { label: string; value: number; lo: number }[] {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = (max - min) / binCount || 1;
  const bins = Array.from({ length: binCount }, (_, i) => ({
    lo: min + i * width,
    label: `${Math.round(min + i * width)}`,
    value: 0,
  }));
  for (const v of values) {
    let idx = Math.floor((v - min) / width);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    bins[idx].value++;
  }
  return bins;
}

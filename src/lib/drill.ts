import type { Row } from './types';

/**
 * Drill-down model.
 *
 * A visualization declares an ordered hierarchy (`drillPath`, e.g.
 * Category → Sub-Category → Product). Clicking a mark records one level of
 * that hierarchy, and the chart then narrows to the clicked rows and regroups
 * by the next column. Levels are transient view state; the hierarchy itself is
 * stored in the analysis document with the visualization.
 */

export type DrillLevel = { column: string; value: string };

export type DrillState = {
  levels: DrillLevel[];
  activeColumn?: string;
  nextColumn?: string;
  x?: string;
  canDrill: boolean;
  depth: number;
};

/** Splits "Category > Sub-Category, Product" and drops unknown or repeated columns. */
export function parseDrillPath(input: string, columns?: string[]): string[] {
  const known = columns ? new Set(columns) : null;
  const out: string[] = [];
  for (const raw of input.split(/[>,]/)) {
    const name = raw.trim();
    if (!name) continue;
    if (known && !known.has(name)) continue;
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

export function formatDrillPath(path: string[]): string {
  return path.join(' > ');
}

/**
 * Resolves what a visualization should show at the current drill depth:
 * the column marks are grouped by (`activeColumn`), the column to regroup by
 * after the next click (`nextColumn`) and the effective X column.
 */
export function drillState(path: string[], levels: DrillLevel[], fallbackX?: string): DrillState {
  const depth = levels.length;
  const activeColumn = path[depth];
  const nextColumn = path[depth + 1];
  return {
    levels,
    activeColumn,
    nextColumn,
    x: depth > 0 ? activeColumn ?? fallbackX : fallbackX,
    canDrill: Boolean(activeColumn && nextColumn),
    depth,
  };
}

export function applyDrill(rows: Row[], levels: DrillLevel[]): Row[] {
  if (!levels.length) return rows;
  return rows.filter((row) => levels.every((level) => String(row[level.column] ?? '(empty)') === level.value));
}

/** Distinct values of `column` among the clicked row ids; used to pick a drill target. */
export function drilledValue(rows: Row[], ids: number[], column: string): string | null {
  const wanted = new Set(ids);
  const values = new Set<string>();
  for (const row of rows) {
    if (!wanted.has(Number(row.__id))) continue;
    values.add(String(row[column] ?? '(empty)'));
    if (values.size > 1) return null;
  }
  return values.size === 1 ? Array.from(values)[0] : null;
}

export function pushDrill(levels: DrillLevel[], level: DrillLevel, path: string[]): DrillLevel[] {
  if (levels.length + 1 >= path.length) return levels;
  return [...levels, level];
}

/** Label for a breadcrumb crumb or tooltip. */
export function drillLabel(level: DrillLevel): string {
  return `${level.column}: ${level.value}`;
}

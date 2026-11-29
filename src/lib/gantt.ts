import type { Row, VizSpec } from './types';

const DAY = 86_400_000;

export const GANTT_MAX_TASKS = 80;

export type GanttTask = {
  id: number;
  label: string;
  start: number;
  end: number;
  colorKey: string;
};

export type GanttModel = {
  tasks: GanttTask[];
  min: number;
  max: number;
  skipped: number;
  total: number;
};

/**
 * Turn tabular rows into ordered Gantt tasks. Invalid dates and reversed
 * ranges are skipped rather than rendering negative bars. The model is pure so
 * the chart and tests share exactly the same rules.
 */
export function ganttModel(
  rows: Row[],
  spec: Pick<VizSpec, 'x' | 'start' | 'end' | 'colorBy'>
): GanttModel {
  const { x: labelField, start: startField, end: endField, colorBy } = spec;
  if (!labelField || !startField || !endField) {
    return { tasks: [], min: 0, max: DAY, skipped: 0, total: 0 };
  }

  const tasks: GanttTask[] = [];
  let skipped = 0;

  for (const row of rows) {
    const start = Date.parse(String(row[startField] ?? ''));
    const end = Date.parse(String(row[endField] ?? ''));
    const id = Number(row.__id);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || !Number.isFinite(id)) {
      skipped += 1;
      continue;
    }
    tasks.push({
      id,
      label: String(row[labelField] ?? '(empty)'),
      start,
      end,
      colorKey: colorBy ? String(row[colorBy] ?? '(empty)') : '',
    });
  }

  tasks.sort((a, b) => a.start - b.start || a.label.localeCompare(b.label));
  const total = tasks.length;
  const shown = tasks.slice(0, GANTT_MAX_TASKS);
  if (!shown.length) return { tasks: [], min: 0, max: DAY, skipped, total };

  const min = Math.min(...shown.map((task) => task.start));
  let max = Math.max(...shown.map((task) => task.end));
  if (max === min) max = min + DAY;
  return { tasks: shown, min, max, skipped, total };
}

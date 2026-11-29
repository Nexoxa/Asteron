import { describe, expect, it } from 'vitest';
import { GANTT_MAX_TASKS, ganttModel } from '../src/lib/gantt';
import type { Row } from '../src/lib/types';

const spec = { x: 'Task', start: 'Start', end: 'End', colorBy: 'Team' };
const rows: Row[] = [
  { __id: 1, Task: 'Build', Start: '2024-01-01', End: '2024-01-05', Team: 'A' },
  { __id: 2, Task: 'Test', Start: '2024-01-03', End: '2024-01-08', Team: 'B' },
  { __id: 3, Task: 'Reversed', Start: '2024-01-09', End: '2024-01-02', Team: 'A' },
  { __id: 4, Task: 'Missing', Start: '', End: '2024-01-05', Team: 'A' },
];

describe('Gantt model', () => {
  it('orders valid tasks by start date and keeps their grouping', () => {
    const model = ganttModel(rows, spec);
    expect(model.tasks.map((task) => task.label)).toEqual(['Build', 'Test']);
    expect(model.tasks.map((task) => task.colorKey)).toEqual(['A', 'B']);
    expect(model.min).toBe(Date.parse('2024-01-01'));
    expect(model.max).toBe(Date.parse('2024-01-08'));
    expect(model.skipped).toBe(2);
    expect(model.total).toBe(2);
  });

  it('caps the task list while retaining the total', () => {
    const many: Row[] = Array.from({ length: GANTT_MAX_TASKS + 5 }, (_, index) => ({
      __id: index,
      Task: `Task ${index}`,
      Start: '2024-01-01',
      End: '2024-01-03',
      Team: 'A',
    }));
    const model = ganttModel(many, spec);
    expect(model.tasks).toHaveLength(GANTT_MAX_TASKS);
    expect(model.total).toBe(GANTT_MAX_TASKS + 5);
  });

  it('returns an empty model when fields are not configured', () => {
    expect(ganttModel(rows, { x: 'Task' }).tasks).toEqual([]);
    expect(ganttModel(rows, { x: 'Task', start: 'Start', end: 'End' }).tasks).toHaveLength(2);
  });

  it('extends a zero-length range so the axis remains drawable', () => {
    const model = ganttModel(
      [{ __id: 1, Task: 'One day', Start: '2024-01-01', End: '2024-01-01' }],
      { x: 'Task', start: 'Start', end: 'End' }
    );
    expect(model.max).toBeGreaterThan(model.min);
  });
});

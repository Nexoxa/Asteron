import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analysisSteps,
  createSchedule,
  describeSchedule,
  readSchedule,
  recordAnalysisRun,
  runAnalysis,
  scheduleDue,
} from '../src/lib/automation';
import { parseCSV } from '../src/lib/csv';
import { createUrlSource } from '../src/lib/refresh';
import type { Dataset } from '../src/lib/types';

const prepare = (): Dataset => ({
  ...parseCSV('amount\n2\n4\n', 'Orders'),
  cleansing: [{ op: 'change-type', column: 'amount', type: 'number' }],
  transforms: [{ op: 'math', column: 'amount', formula: 'multiply', value: '2', name: 'Amount ×2' }],
});

describe('analytical automation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is due only after the interval and never in manual mode', () => {
    const schedule = createSchedule(1_000_000);
    expect(scheduleDue(schedule, 9_999_999)).toBe(false);
    expect(scheduleDue({ ...schedule, intervalMinutes: 15 }, 1_000_000 + 14 * 60_000)).toBe(false);
    expect(scheduleDue({ ...schedule, intervalMinutes: 15 }, 1_000_000 + 15 * 60_000)).toBe(true);
    const run = recordAnalysisRun(schedule, { rows: 2, steps: 2, outcome: 'ok' }, 1_000_000 + 60_000);
    expect(scheduleDue({ ...run, intervalMinutes: 5 }, 1_000_000 + 60_000 + 4 * 60_000)).toBe(false);
    expect(scheduleDue({ ...run, intervalMinutes: 5 }, 1_000_000 + 60_000 + 5 * 60_000)).toBe(true);
  });

  it('records runs newest first and keeps the latest twenty', () => {
    let schedule = createSchedule(0);
    for (let at = 0; at < 25; at += 1) {
      schedule = recordAnalysisRun(schedule, { rows: at, steps: 0, outcome: 'ok', at });
    }
    expect(schedule.runs).toHaveLength(20);
    expect(schedule.runs[0].at).toBe(24);
    expect(schedule.lastRun).toBe(24);
  });

  it('runs the analysis over the recorded preparation without refetching', async () => {
    const { dataset: next, schedule } = await runAnalysis(prepare(), null, [], 5_000);
    expect(next.rows).toEqual([
      expect.objectContaining({ amount: 2, 'Amount ×2': 4 }),
      expect.objectContaining({ amount: 4, 'Amount ×2': 8 }),
    ]);
    expect(analysisSteps(next)).toBe(2);
    expect(schedule.runs[0]).toEqual({ at: 5_000, rows: 2, steps: 2, outcome: 'ok' });
  });

  it('refreshes the URL source before re-preparing, and reports failures honestly', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('amount\n3\n', { status: 200 })));
    const source = { ...createUrlSource('http://a/orders.csv', 0), lastRefresh: 0 };
    const { dataset: next, schedule } = await runAnalysis(prepare(), source);
    expect(next.rows.map((row) => row['Amount ×2'])).toEqual([6]);
    expect(schedule.runs[0].rows).toBe(1);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    await expect(
      runAnalysis(prepare(), source),
    ).rejects.toThrow('HTTP 503');
  });

  it('survives a document JSON round-trip with its run history', () => {
    const ran = recordAnalysisRun({ ...createSchedule(500), intervalMinutes: 15 }, { rows: 950, steps: 2, outcome: 'ok', at: 5_000 });
    const payload = JSON.parse(JSON.stringify({ app: 'asteron', version: 9, schedule: ran }));
    expect(readSchedule(payload.schedule)).toEqual(ran);
  });

  it('ignores missing or malformed schedules', () => {
    expect(readSchedule(undefined)).toBeNull();
    expect(readSchedule({ lastRun: 1 })).toBeNull();
    expect(readSchedule({ intervalMinutes: 0, lastRun: 1, runs: [{ at: 1 }, { at: 2, rows: 1, steps: 0, outcome: 'ok' }] })).toEqual({
      intervalMinutes: 0,
      lastRun: 1,
      runs: [{ at: 2, rows: 1, steps: 0, outcome: 'ok' }],
    });
  });

  it('describes the schedule and its last run', () => {
    const schedule = createSchedule(0);
    expect(describeSchedule(schedule)).toBe('manual · no runs yet');
    const ran = recordAnalysisRun({ ...schedule, intervalMinutes: 5 }, { rows: 950, steps: 1, outcome: 'ok', at: Date.now() });
    expect(describeSchedule(ran)).toContain('every 5 min · 950 rows · 1 preparation step');
    const failed = recordAnalysisRun(ran, { rows: 0, steps: 0, outcome: 'failed', message: 'HTTP 503' });
    expect(describeSchedule(failed)).toContain('failed · HTTP 503');
  });
});

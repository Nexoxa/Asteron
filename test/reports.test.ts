import { describe, expect, it } from 'vitest';
import { createReport, describeRun, dueReport, recordRun, reportCsv } from '../src/lib/reports';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'Region', type: 'string' },
  { name: 'Notes', type: 'string' },
];

describe('saved reports', () => {
  it('saves a named report per page with a manual interval', () => {
    const report = createReport('  Monthly sales  ', 'page-1', 500);
    expect(report.name).toBe('Monthly sales');
    expect(report.pageId).toBe('page-1');
    expect(report.intervalMinutes).toBe(0);
    expect(report.lastRun).toBe(500);
    expect(report.runs).toEqual([]);
    expect(createReport('  ', 'page-1').name).toBe('Untitled report');
  });

  it('records runs newest first, marks the last run and keeps the latest twenty', () => {
    let report = createReport('Weekly', 'page-2', 0);
    report = recordRun(report, { rows: 12, outcome: 'ok', at: 1_000 });
    report = recordRun(report, { rows: 0, outcome: 'failed', message: 'HTTP 503', at: 2_000 });
    expect(report.lastRun).toBe(2_000);
    expect(report.runs[0]).toEqual({ at: 2_000, rows: 0, outcome: 'failed', message: 'HTTP 503' });
    expect(report.runs[1]).toEqual({ at: 1_000, rows: 12, outcome: 'ok', message: undefined });
    for (let at = 0; at < 30; at += 1) report = recordRun(report, { rows: at, outcome: 'ok', at });
    expect(report.runs).toHaveLength(20);
    expect(report.runs[0].at).toBe(29);
  });

  it('is due only after the interval and never in manual mode', () => {
    const report = createReport('Weekly', 'page-1', 1_000_000);
    expect(dueReport(report, 9_999_999)).toBe(false);
    const hourly = { ...report, intervalMinutes: 60 };
    expect(dueReport(hourly, 1_000_000 + 59 * 60_000)).toBe(false);
    expect(dueReport(hourly, 1_000_000 + 60 * 60_000)).toBe(true);
    const run = recordRun(hourly, { rows: 5, outcome: 'ok', at: 1_000_000 + 60 * 60_000 });
    expect(dueReport(run, 1_000_000 + 119 * 60_000)).toBe(false);
  });

  it('exports the current rows as CSV with escaped values', () => {
    const rows: Row[] = [
      { Region: 'West', Notes: 'say "hi", twice' },
      { Region: 'East', Notes: null },
    ];
    expect(reportCsv(columns, rows)).toBe('Region,Notes\nWest,"say ""hi"", twice"\nEast,');
  });

  it('describes the last run or the empty schedule', () => {
    const report = createReport('Weekly', 'page-1', 1_000);
    expect(describeRun(report)).toBe('manual · no runs yet');
    const ok = recordRun({ ...report, intervalMinutes: 5 }, { rows: 950, outcome: 'ok', at: Date.now() });
    expect(describeRun(ok)).toContain('every 5 min · exported 950 rows');
    const failed = recordRun(report, { rows: 0, outcome: 'failed', message: 'HTTP 503' });
    expect(describeRun(failed)).toContain('failed · HTTP 503');
  });
});

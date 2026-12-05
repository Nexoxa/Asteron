import { describe, expect, it } from 'vitest';
import { analysisFileName, analysisLink, createReport, describeRun, dueReport, readReports, recordRun, reportCsv } from '../src/lib/reports';
import { readUrlSource } from '../src/lib/refresh';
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

  it('survives a document JSON round-trip with reports and URL sources', () => {
    const report = recordRun(createReport('Weekly', 'page-1', 500), { rows: 950, outcome: 'ok', at: 2_000 });
    const source = { url: 'http://127.0.0.1:5280/orders.csv', intervalMinutes: 5, lastRefresh: 1_000 };
    const payload = JSON.parse(JSON.stringify({ app: 'asteron', version: 8, reports: [report], urlSource: source }));
    expect(readReports(payload.reports)).toEqual([report]);
    expect(readUrlSource(payload.urlSource)).toEqual(source);
  });

  it('keeps a stable downloaded analysis name', () => {
    expect(analysisFileName('127.0.0.1')).toBe('127-0-0-1.asteron');
    expect(analysisFileName('Retail Sales')).toBe('retail-sales.asteron');
    expect(analysisFileName('  ---  ')).toBe('analysis.asteron');
  });

  it('opens a saved analysis from an analysis link', () => {
    expect(analysisLink('?page=2')).toBeNull();
    expect(analysisLink('?analysis=%20%20')).toBeNull();
    expect(analysisLink('?analysis=http://127.0.0.1:5280/saved.asteron')).toBe(
      'http://127.0.0.1:5280/saved.asteron',
    );
  });

  it('ignores malformed saved reports and URL sources', () => {
    expect(readReports(undefined)).toEqual([]);
    expect(readReports([{ id: 1 }, { id: 'a', name: 'b', pageId: 'c', intervalMinutes: 1, lastRun: 1, runs: [] }]))
      .toEqual([{ id: 'a', name: 'b', pageId: 'c', intervalMinutes: 1, lastRun: 1, runs: [] }]);
    expect(readUrlSource(null)).toBeNull();
    expect(readUrlSource({ url: '   ' })).toBeNull();
    expect(readUrlSource({ url: 'https://api.example.com/x.csv' })).toEqual({
      url: 'https://api.example.com/x.csv',
      intervalMinutes: 0,
      lastRefresh: 0,
    });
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

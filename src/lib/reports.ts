import type { Column, Row } from './types';

/**
 * A saved report is a page plus the interval it recurs on. Running it exports
 * the page's current rows and records the run, so every export is observable
 * and the schedule never rewrites the analysis.
 */
export type ReportRun = { at: number; rows: number; outcome: 'ok' | 'failed'; message?: string };

export type SavedReport = {
  id: string;
  name: string;
  pageId: string;
  intervalMinutes: number;
  lastRun: number;
  runs: ReportRun[];
};

export function createReport(name: string, pageId: string, now = Date.now()): SavedReport {
  const trimmed = name.trim() || 'Untitled report';
  return { id: `${pageId}:${trimmed}`, name: trimmed, pageId, intervalMinutes: 0, lastRun: now, runs: [] };
}

export function dueReport(report: SavedReport, now = Date.now()): boolean {
  if (!report.intervalMinutes) return false;
  return now - report.lastRun >= report.intervalMinutes * 60_000;
}

export function recordRun(
  report: SavedReport,
  run: { rows: number; outcome: ReportRun['outcome']; message?: string; at?: number },
  now = Date.now(),
): SavedReport {
  const at = run.at ?? now;
  return {
    ...report,
    lastRun: at,
    runs: [{ at, rows: run.rows, outcome: run.outcome, message: run.message }, ...report.runs].slice(0, 20),
  };
}

export function reportCsv(columns: Column[], rows: Row[]): string {
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    columns.map((column) => escape(column.name)).join(','),
    ...rows.map((row) => columns.map((column) => escape(row[column.name])).join(',')),
  ].join('\n');
}

/** The download name for a saved analysis, derived from the dataset name. */
export function analysisFileName(datasetName: string): string {
  return `${datasetName.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-+|-+$/g, '') || 'analysis'}.asteron`;
}

/**
 * A link that opens a saved analysis: `?analysis=<url>`, used for reproducible
 * save-and-reopen checks and for sharing a document from a URL.
 */
export function analysisLink(search: string): string | null {
  const link = new URLSearchParams(search).get('analysis');
  return link && link.trim() ? link.trim() : null;
}

/** Reads saved reports from a document payload, ignoring entries that are not reports. */
export function readReports(value: unknown): SavedReport[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry: any) =>
      entry &&
      typeof entry.id === 'string' &&
      typeof entry.name === 'string' &&
      typeof entry.pageId === 'string' &&
      typeof entry.intervalMinutes === 'number' &&
      typeof entry.lastRun === 'number' &&
      Array.isArray(entry.runs),
  );
}

export function describeRun(report: SavedReport): string {
  const last = report.runs[0];
  const interval = report.intervalMinutes ? `every ${report.intervalMinutes} min` : 'manual';
  if (!last) return `${interval} · no runs yet`;
  const outcome = last.outcome === 'ok' ? `exported ${last.rows.toLocaleString()} rows` : `failed · ${last.message ?? 'unknown error'}`;
  return `${interval} · ${outcome} · ${new Date(last.at).toLocaleTimeString()}`;
}

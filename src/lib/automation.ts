import { applyPreparation, fetchSource, type UrlSource } from './refresh';
import type { Dataset } from './types';

/**
 * Analytical automation schedules the analysis itself: a run re-applies the
 * recorded preparation (and refreshes the URL source when there is one), then
 * records the run. Runs never edit the source data and keep the latest twenty.
 */
export type AnalysisRun = { at: number; rows: number; steps: number; outcome: 'ok' | 'failed'; message?: string };

export type AnalysisSchedule = { intervalMinutes: number; lastRun: number; runs: AnalysisRun[] };

export function createSchedule(now = Date.now()): AnalysisSchedule {
  return { intervalMinutes: 0, lastRun: now, runs: [] };
}

export function analysisSteps(dataset: Dataset): number {
  return (dataset.cleansing?.length ?? 0) + (dataset.transforms?.length ?? 0);
}

/** Reads the saved schedule from a document payload; older documents have none. */
export function readSchedule(value: unknown): AnalysisSchedule | null {
  const schedule = value as any;
  if (!schedule || typeof schedule.intervalMinutes !== 'number' || typeof schedule.lastRun !== 'number') return null;
  const runs = Array.isArray(schedule.runs) ? schedule.runs.filter((run: any) => run && typeof run.at === 'number' && typeof run.rows === 'number' && typeof run.steps === 'number' && (run.outcome === 'ok' || run.outcome === 'failed')) : [];
  return { intervalMinutes: schedule.intervalMinutes, lastRun: schedule.lastRun, runs };
}

export function scheduleDue(schedule: AnalysisSchedule, now = Date.now()): boolean {
  if (!schedule.intervalMinutes) return false;
  return now - schedule.lastRun >= schedule.intervalMinutes * 60_000;
}

export function recordAnalysisRun(
  schedule: AnalysisSchedule,
  run: Omit<AnalysisRun, 'at'> & { at?: number },
  now = Date.now(),
): AnalysisSchedule {
  const at = run.at ?? now;
  return { ...schedule, lastRun: at, runs: [{ ...run, at }, ...schedule.runs].slice(0, 20) };
}

export async function runAnalysis(
  dataset: Dataset,
  source: UrlSource | null,
  tables: Dataset[] = [],
  now = Date.now(),
): Promise<{ dataset: Dataset; schedule: AnalysisSchedule }> {
  const fresh = source ? await fetchSource(source) : dataset;
  const prepared = applyPreparation(fresh, tables, dataset.cleansing, dataset.transforms);
  const run: AnalysisRun = {
    at: now,
    rows: prepared.rows.length,
    steps: analysisSteps(prepared),
    outcome: 'ok',
  };
  return { dataset: prepared, schedule: recordAnalysisRun(createSchedule(now), run, now) };
}

export function describeSchedule(schedule: AnalysisSchedule): string {
  const interval = schedule.intervalMinutes ? `every ${schedule.intervalMinutes} min` : 'manual';
  const last = schedule.runs[0];
  if (!last) return `${interval} · no runs yet`;
  const outcome =
    last.outcome === 'ok'
      ? `${last.rows.toLocaleString()} rows · ${last.steps} preparation step${last.steps === 1 ? '' : 's'}`
      : `failed · ${last.message ?? 'unknown error'}`;
  return `${interval} · ${outcome} · ${new Date(last.at).toLocaleTimeString()}`;
}

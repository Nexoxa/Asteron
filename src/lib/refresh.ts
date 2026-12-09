import { applyCleanOps } from './clean';
import { parseCSV, parseJSONRecords } from './csv';
import { applyTransformOps } from './transform';
import type { CleanOp, Column, Dataset, Row, TransformOp } from './types';

/**
 * A dataset loaded from an HTTP endpoint.
 *
 * `intervalSeconds` is the live poll interval (0 = manual only). In `append`
 * mode each payload is prepared and then merged into the current rows, with
 * optional key de-duplication and a bounded row buffer. Freshness, failure
 * count and the last attempt drive the visible stale state and retry backoff.
 */
export type LiveMode = 'replace' | 'append';
export type LiveState = 'manual' | 'paused' | 'waiting' | 'live' | 'stale' | 'error';

export type UrlSource = {
  url: string;
  intervalSeconds: number;
  lastRefresh: number;
  lastAttempt: number;
  failures: number;
  paused: boolean;
  mode: LiveMode;
  keyColumn: string;
  maxRows: number;
  dropped: number;
};

export const DEFAULT_MAX_ROWS = 50_000;
export const FETCH_TIMEOUT_MS = 15_000;

export function createUrlSource(url: string, now = Date.now()): UrlSource {
  return {
    url,
    intervalSeconds: 0,
    lastRefresh: now,
    lastAttempt: 0,
    failures: 0,
    paused: false,
    mode: 'replace',
    keyColumn: '',
    maxRows: DEFAULT_MAX_ROWS,
    dropped: 0,
  };
}

export function parseSourceText(text: string, name: string): Dataset {
  const trimmed = text.trim();
  return trimmed.startsWith('[') || trimmed.startsWith('{')
    ? parseJSONRecords(trimmed, name)
    : parseCSV(text, name);
}

export async function fetchSource(source: UrlSource): Promise<Dataset> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(source.url, { signal: controller.signal });
  } catch (error: any) {
    if (controller.signal.aborted) throw new Error('The endpoint did not answer within 15 seconds.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`The endpoint returned HTTP ${res.status}.`);
  let label = source.url;
  try {
    label = new URL(source.url).hostname;
  } catch {
    /* keep the raw url */
  }
  return parseSourceText(await res.text(), label);
}

/** Re-applies cleansing and transform steps recorded on the loaded analysis. */
export function applyPreparation(
  dataset: Dataset,
  tables: Dataset[] = [],
  cleansing: CleanOp[] = dataset.cleansing ?? [],
  transforms: TransformOp[] = dataset.transforms ?? [],
): Dataset {
  // Replay the recorded steps from the raw data, so refreshing a prepared
  // dataset re-applies exactly the recorded steps instead of stacking them.
  const bare: Dataset = { ...dataset, cleansing: [], transforms: [] };
  const cleaned = applyCleanOps(bare, cleansing).dataset;
  const transformed = applyTransformOps(cleaned, transforms, tables).dataset;
  return { ...transformed, cleansing, transforms };
}

/**
 * Merges prepared incoming rows into the current table.
 *
 * A key column skips rows whose key already exists (first row wins). Without a
 * key every incoming row is appended. The buffer keeps the newest `maxRows`
 * rows and reports how many oldest rows it dropped. New columns are added with
 * their incoming type; existing columns keep their type.
 */
export function appendDataset(
  base: Dataset,
  incoming: Dataset,
  keyColumn = '',
  maxRows = DEFAULT_MAX_ROWS,
): { dataset: Dataset; added: number; skipped: number; dropped: number } {
  const columns: Column[] = [...base.columns];
  const known = new Set(columns.map((column) => column.name));
  for (const column of incoming.columns) {
    if (!known.has(column.name)) {
      columns.push(column);
      known.add(column.name);
    }
  }

  const rows: Row[] = base.rows.map((row) => ({ ...row }));
  const keys = new Set<string>();
  if (keyColumn) {
    for (const row of rows) {
      const value = row[keyColumn];
      if (value !== null && value !== undefined && String(value).trim() !== '') keys.add(String(value));
    }
  }

  let nextId = rows.reduce((highest, row) => Math.max(highest, Number(row.__id) || 0), 0) + 1;
  let added = 0;
  let skipped = 0;
  for (const incomingRow of incoming.rows) {
    const key = keyColumn ? incomingRow[keyColumn] : undefined;
    if (keyColumn && key !== null && key !== undefined && String(key).trim() !== '') {
      const text = String(key);
      if (keys.has(text)) {
        skipped += 1;
        continue;
      }
      keys.add(text);
    }
    const row: Row = { __id: nextId++ };
    for (const column of columns) row[column.name] = incomingRow[column.name];
    rows.push(row);
    added += 1;
  }

  const limit = maxRows > 0 ? Math.floor(maxRows) : Infinity;
  const dropped = Math.max(0, rows.length - limit);
  const kept = dropped ? rows.slice(dropped) : rows;
  return {
    dataset: { ...base, columns, rows: kept },
    added,
    skipped,
    dropped,
  };
}

/** Reads a URL source from a document payload; older documents used minutes. */
export function readUrlSource(value: unknown): UrlSource | null {
  const source = value as any;
  if (!source || typeof source.url !== 'string' || !source.url.trim()) return null;
  const legacyMinutes = typeof source.intervalMinutes === 'number' ? source.intervalMinutes : 0;
  const intervalSeconds =
    typeof source.intervalSeconds === 'number' ? Math.max(0, Math.floor(source.intervalSeconds)) : Math.max(0, Math.round(legacyMinutes * 60));
  return {
    url: source.url,
    intervalSeconds,
    lastRefresh: typeof source.lastRefresh === 'number' ? source.lastRefresh : 0,
    lastAttempt: typeof source.lastAttempt === 'number' ? source.lastAttempt : 0,
    failures: typeof source.failures === 'number' ? Math.max(0, Math.floor(source.failures)) : 0,
    paused: source.paused === true,
    mode: source.mode === 'append' ? 'append' : 'replace',
    keyColumn: typeof source.keyColumn === 'string' ? source.keyColumn : '',
    maxRows: typeof source.maxRows === 'number' && source.maxRows > 0 ? Math.floor(source.maxRows) : DEFAULT_MAX_ROWS,
    dropped: typeof source.dropped === 'number' ? Math.max(0, Math.floor(source.dropped)) : 0,
  };
}

/** Exponential retry delay in seconds, capped at two minutes. */
export function retryDelaySeconds(source: UrlSource): number {
  if (!source.intervalSeconds) return 0;
  return Math.min(source.intervalSeconds * 2 ** Math.min(source.failures, 5), 120);
}

export function isDue(source: UrlSource, now = Date.now()): boolean {
  if (!source.intervalSeconds || source.paused) return false;
  const anchor = Math.max(source.lastAttempt, source.lastRefresh);
  const wait = source.failures > 0 ? Math.max(source.intervalSeconds, retryDelaySeconds(source)) : source.intervalSeconds;
  return now - anchor >= wait * 1000;
}

export function liveState(source: UrlSource, now = Date.now()): LiveState {
  if (!source.intervalSeconds) return 'manual';
  if (source.paused) return 'paused';
  if (source.failures > 0) return 'error';
  if (!source.lastRefresh) return 'waiting';
  const staleAfter = Math.max(source.intervalSeconds * 2, 30) * 1000;
  return now - source.lastRefresh > staleAfter ? 'stale' : 'live';
}

function ageText(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

export function refreshSummary(source: UrlSource, now = Date.now()): string {
  let host = source.url;
  try {
    host = new URL(source.url).hostname || source.url;
  } catch {
    /* keep the raw url */
  }
  const state = liveState(source, now);
  if (state === 'manual') return `${host} · manual refresh`;
  if (state === 'paused') return `${host} · paused`;
  if (state === 'waiting') return `${host} · waiting for first fetch`;
  const age = source.lastRefresh ? ageText((now - source.lastRefresh) / 1000) : '—';
  if (state === 'error') return `${host} · ${source.failures} failed · last data ${age} ago`;
  if (state === 'stale') return `${host} · stale · last data ${age} ago`;
  return `${host} · live every ${ageText(source.intervalSeconds)} · updated ${age} ago`;
}

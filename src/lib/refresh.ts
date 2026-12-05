import { applyCleanOps } from './clean';
import { parseCSV, parseJSONRecords } from './csv';
import { applyTransformOps } from './transform';
import type { CleanOp, Dataset, TransformOp } from './types';

/**
 * A dataset loaded from an HTTP endpoint, its refresh interval (0 = manual
 * only) and when it last refreshed. Refreshing fetches the endpoint again and
 * re-applies the recorded preparation steps, so the analysis keeps its shape.
 */
export type UrlSource = {
  url: string;
  intervalMinutes: number;
  lastRefresh: number;
};

export function parseSourceText(text: string, name: string): Dataset {
  const trimmed = text.trim();
  return trimmed.startsWith('[') || trimmed.startsWith('{')
    ? parseJSONRecords(trimmed, name)
    : parseCSV(text, name);
}

export async function fetchSource(source: UrlSource): Promise<Dataset> {
  const res = await fetch(source.url);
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

/** Reads a URL source from a document payload; older documents have none. */
export function readUrlSource(value: unknown): UrlSource | null {
  const source = value as any;
  if (!source || typeof source.url !== 'string' || !source.url.trim()) return null;
  return {
    url: source.url,
    intervalMinutes: typeof source.intervalMinutes === 'number' ? source.intervalMinutes : 0,
    lastRefresh: typeof source.lastRefresh === 'number' ? source.lastRefresh : 0,
  };
}

export function isDue(source: UrlSource, now = Date.now()): boolean {
  if (!source.intervalMinutes) return false;
  return now - source.lastRefresh >= source.intervalMinutes * 60_000;
}

export function refreshSummary(source: UrlSource): string {
  let host = source.url;
  try {
    host = new URL(source.url).hostname || source.url;
  } catch {
    /* keep the raw url */
  }
  return source.intervalMinutes
    ? `${host} · every ${source.intervalMinutes} min`
    : `${host} · manual refresh`;
}

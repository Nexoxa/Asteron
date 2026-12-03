import type { ErrorBars } from './types';

/**
 * Spread of the rows behind an aggregated bar. Returns null when a single row
 * cannot provide a sample spread.
 */
export function variation(values: number[], kind: ErrorBars): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n < 2) return null;
  const mean = clean.reduce((sum, v) => sum + v, 0) / n;
  const variance = clean.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  if (!Number.isFinite(sd)) return null;
  if (kind === 'sd') return sd;
  const se = sd / Math.sqrt(n);
  return kind === 'ci' ? 1.96 * se : se;
}

import type { Column, Row } from './types';

/**
 * Client for an operator-supplied analytical service.
 *
 * Asteron has no application server. This module is the explicit boundary for
 * Python/R scripts and model execution on a service the operator controls. It
 * validates the endpoint, keeps request construction testable and never sends
 * rows unless the caller invokes it.
 */

export type AnalysisRuntime = 'python' | 'r' | 'enterprise-r';
export type AnalysisScope = 'schema' | 'sample' | 'all';
export type AnalysisColumn = { name: string; type: string };
export type AnalysisRequest = {
  version: 1;
  runtime: AnalysisRuntime;
  profile: 'standard' | 'enterprise';
  script: string;
  data: {
    scope: AnalysisScope;
    columns: AnalysisColumn[];
    rows: Row[];
    rowCount: number;
  };
};
export type AnalysisResponse = {
  columns: AnalysisColumn[];
  rows: Row[];
  logs: string[];
  metrics: Record<string, number | string>;
  modelId?: string;
};

export type AnalysisRequestOptions = {
  runtime: AnalysisRuntime;
  script: string;
  scope: AnalysisScope;
  sampleSize?: number;
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function validateAnalysisEndpoint(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Enter the analytical service endpoint.');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('The endpoint must be a full http(s) URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The endpoint must use https, or http on loopback for local development.');
  }
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error('Use https for a remote service; http is only allowed on localhost or 127.0.0.1.');
  }
  if (url.username || url.password) throw new Error('Do not put credentials in the endpoint URL; use the token field.');
  return url.toString();
}

export function buildAnalysisRequest(
  rows: Row[],
  columns: Column[],
  options: AnalysisRequestOptions
): AnalysisRequest {
  const script = options.script.trim();
  if (!script) throw new Error('Enter a script to run on the service.');
  if (script.length > 200_000) throw new Error('The script is too large for one request.');
  const sampleSize = Math.max(1, Math.min(500, Math.round(options.sampleSize ?? 50)));
  const scopedRows =
    options.scope === 'all'
      ? rows
      : options.scope === 'sample'
        ? rows.slice(0, sampleSize)
        : [];
  return {
    version: 1,
    runtime: options.runtime,
    profile: options.runtime === 'enterprise-r' ? 'enterprise' : 'standard',
    script,
    data: {
      scope: options.scope,
      columns: columns.map((column) => ({ name: column.name, type: column.type })),
      rows: scopedRows,
      rowCount: rows.length,
    },
  };
}

function cleanColumns(value: unknown): AnalysisColumn[] {
  if (!Array.isArray(value)) throw new Error('The service response is missing columns.');
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object') throw new Error('The service returned an invalid column.');
    const column = entry as { name?: unknown; type?: unknown };
    if (typeof column.name !== 'string' || !column.name) throw new Error('The service returned a column without a name.');
    return { name: column.name, type: typeof column.type === 'string' ? column.type : 'string' };
  });
}

function cleanRows(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error('The service response is missing rows.');
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('The service returned a row that is not an object.');
    }
    return entry as Row;
  });
}

export function parseAnalysisResponse(value: unknown): AnalysisResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The service returned an invalid JSON response.');
  }
  const body = value as Record<string, unknown>;
  const logs = Array.isArray(body.logs)
    ? body.logs.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const metrics =
    body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics)
      ? Object.fromEntries(
          Object.entries(body.metrics as Record<string, unknown>).filter(
            (entry): entry is [string, number | string] =>
              typeof entry[1] === 'string' || (typeof entry[1] === 'number' && Number.isFinite(entry[1]))
          )
        )
      : {};
  return {
    columns: cleanColumns(body.columns),
    rows: cleanRows(body.rows),
    logs,
    metrics,
    modelId: typeof body.modelId === 'string' && body.modelId ? body.modelId : undefined,
  };
}

export async function runAnalysisService(
  endpoint: string,
  token: string,
  request: AnalysisRequest,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 30_000
): Promise<AnalysisResponse> {
  const url = validateAnalysisEndpoint(endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token.trim() ? { Authorization: `Bearer ${token.trim()}` } : {}),
      },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError') {
      throw new Error('The analytical service did not answer before the timeout.');
    }
    throw new Error('The analytical service could not be reached.');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`The analytical service returned ${response.status}${detail ? `: ${detail.slice(0, 240)}` : '.'}`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('The analytical service did not return JSON.');
  }
  return parseAnalysisResponse(body);
}

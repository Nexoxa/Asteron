import type { Column, Row } from './types';
import type { Recommendation } from './explore';
import { mean, missingCount, numericValues, stdDev } from './stats';

/**
 * Optional, opt-in model assistance for the Explore panel.
 *
 * The provider is OpenRouter and the key is supplied by the user at runtime. The
 * key is never stored or logged here; only the aggregate profile built by
 * `buildDatasetProfile` is sent, and never row-level values.
 */

export const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_AI_MODEL = 'openrouter/free';
export const AI_MODELS = [
  'openrouter/free',
  'openrouter/auto',
  'openai/gpt-4o-mini',
  'meta-llama/llama-3.3-70b-instruct',
] as const;

const MAX_COLUMNS = 24;
const MAX_TOP_VALUES = 3;
const MAX_SUGGESTIONS = 5;
const REQUEST_TIMEOUT_MS = 60_000;

export type ProfileColumn = {
  name: string;
  type: Column['type'];
  distinct: number;
  missing: number;
  min?: number;
  max?: number;
  mean?: number;
  sd?: number;
  top?: { value: string; count: number }[];
};

export type DatasetProfile = {
  rows: number;
  columns: ProfileColumn[];
  omittedColumns?: number;
  localSuggestions: string[];
};

export type AiSuggestion = {
  title: string;
  detail: string;
};

export type AiConfig = {
  apiKey: string;
  model: string;
};

function round(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const magnitude = Math.abs(value);
  if (magnitude >= 1000) return Math.round(value);
  if (magnitude >= 1) return Math.round(value * 100) / 100;
  return Math.round(value * 10000) / 10000;
}

function distinctCount(rows: Row[], column: string): number {
  const values = new Set<string>();
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    values.add(String(raw));
  }
  return values.size;
}

function topValues(rows: Row[], column: string, limit = MAX_TOP_VALUES): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const raw = row[column];
    if (raw === null || raw === undefined || raw === '') continue;
    const key = String(raw);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));
}

/**
 * Build the only payload the model receives. It is aggregate-only: row counts,
 * column types, cardinality, missing counts, summary statistics and, for
 * low-cardinality text columns, the most common values. High-cardinality text
 * columns deliberately omit their values so identifiers never leave the tab.
 */
export function buildDatasetProfile(
  columns: Column[],
  rows: Row[],
  localSuggestions: Recommendation[] = []
): DatasetProfile {
  const selected = columns.slice(0, MAX_COLUMNS);
  const profile: ProfileColumn[] = selected.map((column) => {
    const entry: ProfileColumn = {
      name: column.name,
      type: column.type,
      distinct: distinctCount(rows, column.name),
      missing: missingCount(rows, column.name),
    };
    if (column.type === 'number') {
      const values = numericValues(rows, column.name);
      if (values.length) {
        entry.min = round(Math.min(...values));
        entry.max = round(Math.max(...values));
        entry.mean = round(mean(values));
        entry.sd = round(stdDev(values));
      }
    } else if (column.type === 'date') {
      const dates = rows
        .map((row) => row[column.name])
        .filter((value) => value !== null && value !== undefined && value !== '')
        .map(String)
        .sort();
      if (dates.length) {
        entry.top = [{ value: dates[0], count: 1 }, { value: dates[dates.length - 1], count: 1 }];
      }
    } else if (
      entry.distinct > 0 &&
      entry.distinct <= 12 &&
      (rows.length <= 3 || entry.distinct / rows.length < 0.9)
    ) {
      entry.top = topValues(rows, column.name);
    }
    return entry;
  });
  return {
    rows: rows.length,
    columns: profile,
    omittedColumns: Math.max(0, columns.length - selected.length) || undefined,
    localSuggestions: localSuggestions.slice(0, 6).map((item) => item.title),
  };
}

export function buildMessages(profile: DatasetProfile): { role: 'system' | 'user'; content: string }[] {
  return [
    {
      role: 'system',
      content:
        'You are Asteron\'s analytical assistant. You receive an aggregate profile of a dataset that is already loaded in a local BI tool; no rows are sent. ' +
        'Propose 3 to 5 specific, useful exploration ideas. Each idea must use only the column names in the profile and must be achievable with these features: ' +
        'charts (bar, line, scatter, box, heatmap, cross table, treemap, map, KPI), filters and marking, hypothesis tests (t-tests, ANOVA, chi-square, ' +
        'Mann-Whitney, Wilcoxon, Kruskal-Wallis, Friedman, normality, Levene), sampling and confidence intervals, process control, what-if scenarios. ' +
        'Do not claim that a result is significant or invent values; describe what to check. Do not suggest regression, machine learning or external connectors. ' +
        'Return strict JSON only, with the shape {"suggestions":[{"title":"short imperative title","detail":"one or two sentences naming the columns and why"}]}. ' +
        'No markdown fences, no prose outside the JSON.',
    },
    { role: 'user', content: JSON.stringify(profile) },
  ];
}

function stripFences(text: string): string {
  return text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
}

export function parseAiSuggestions(content: string): AiSuggestion[] {
  const text = stripFences(String(content ?? ''));
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The model did not return JSON suggestions.');
  const candidates = [text, text.slice(start, end + 1)];
  let parsed: unknown;
  let parsedOk = false;
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate);
      parsedOk = true;
      break;
    } catch {
      // Try the next shape; a bare array is not valid after slicing at the braces.
    }
  }
  if (!parsedOk) throw new Error('The model returned malformed JSON.');
  const raw =
    Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? (parsed as any).suggestions : null;
  if (!Array.isArray(raw)) throw new Error('The model response had no suggestions array.');
  const seen = new Set<string>();
  const suggestions: AiSuggestion[] = [];
  for (const item of raw) {
    const title = typeof item === 'string' ? item : item && typeof item.title === 'string' ? item.title : '';
    const detail = item && typeof item.detail === 'string' ? item.detail : '';
    const cleanTitle = title.trim().slice(0, 160);
    const cleanDetail = detail.trim().slice(0, 600);
    if (!cleanTitle || !cleanDetail || seen.has(cleanTitle)) continue;
    seen.add(cleanTitle);
    suggestions.push({ title: cleanTitle, detail: cleanDetail });
    if (suggestions.length >= MAX_SUGGESTIONS) break;
  }
  if (!suggestions.length) throw new Error('The model returned no usable suggestions.');
  return suggestions;
}

function errorText(status: number, detail: string): string {
  if (status === 401 || status === 403) return 'OpenRouter rejected the API key. Check the key and try again.';
  if (status === 402) return 'OpenRouter says this key has no remaining credits.';
  if (status === 429) return 'OpenRouter rate-limited the request. Wait a moment and try again.';
  return detail || `OpenRouter returned HTTP ${status}.`;
}

export async function requestAiSuggestions(
  profile: DatasetProfile,
  config: AiConfig,
  fetchImpl: typeof fetch = fetch
): Promise<AiSuggestion[]> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) throw new Error('Enter an OpenRouter API key first.');
  const model = config.model.trim() || DEFAULT_AI_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(OPENROUTER_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Asteron',
      },
      body: JSON.stringify({
        model,
        messages: buildMessages(profile),
        temperature: 0.2,
        max_tokens: 700,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new Error('OpenRouter did not respond in time.');
    throw new Error('Could not reach OpenRouter. Check the connection and that the API allows browser requests.');
  } finally {
    clearTimeout(timer);
  }

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    // A non-JSON body is reported through the status below.
  }
  if (!response.ok) {
    const detail = typeof data?.error?.message === 'string' ? data.error.message : '';
    throw new Error(errorText(response.status, detail));
  }
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('OpenRouter returned an empty response.');
  return parseAiSuggestions(content);
}

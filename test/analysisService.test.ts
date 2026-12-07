import { describe, expect, it, vi } from 'vitest';
import {
  buildAnalysisRequest,
  parseAnalysisResponse,
  runAnalysisService,
  validateAnalysisEndpoint,
} from '../src/lib/analysisService';
import {
  SCRIPT_LIBRARY_KEY,
  loadScriptLibrary,
  makeSnippet,
  parseScriptLibrary,
  removeSnippet,
  saveScriptLibrary,
  upsertSnippet,
} from '../src/lib/scriptLibrary';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'Machine', type: 'string' },
  { name: 'OEE %', type: 'number' },
];
const rows: Row[] = Array.from({ length: 60 }, (_, index) => ({
  __id: index + 1,
  Machine: `M${index % 6}`,
  'OEE %': 70 + (index % 10),
}));

describe('analysis service boundary', () => {
  it('accepts https and loopback http endpoints only', () => {
    expect(validateAnalysisEndpoint('https://analysis.example.com/run')).toBe('https://analysis.example.com/run');
    expect(validateAnalysisEndpoint('http://127.0.0.1:4317/run')).toBe('http://127.0.0.1:4317/run');
    expect(() => validateAnalysisEndpoint('http://analysis.example.com/run')).toThrow(/https/);
    expect(() => validateAnalysisEndpoint('https://user:pass@analysis.example.com/run')).toThrow(/credentials/);
    expect(() => validateAnalysisEndpoint('not a url')).toThrow(/full http/);
  });

  it('builds schema, sample and all-row requests without sending more than asked', () => {
    const schema = buildAnalysisRequest(rows, columns, { runtime: 'python', script: 'print(1)', scope: 'schema' });
    expect(schema.data.rows).toHaveLength(0);
    expect(schema.data.rowCount).toBe(60);
    const sample = buildAnalysisRequest(rows, columns, { runtime: 'r', script: 'print(1)', scope: 'sample', sampleSize: 25 });
    expect(sample.data.rows).toHaveLength(25);
    expect(sample.profile).toBe('standard');
    const all = buildAnalysisRequest(rows, columns, { runtime: 'enterprise-r', script: 'print(1)', scope: 'all' });
    expect(all.data.rows).toHaveLength(60);
    expect(all.profile).toBe('enterprise');
    expect(() => buildAnalysisRequest(rows, columns, { runtime: 'python', script: ' ', scope: 'schema' })).toThrow(/script/);
  });

  it('validates and normalises a service response', () => {
    const parsed = parseAnalysisResponse({
      columns: [{ name: 'score' }],
      rows: [{ score: 0.9 }],
      logs: ['ok', 3],
      metrics: { accuracy: 0.9, note: 'holdout' },
      modelId: 'model-1',
    });
    expect(parsed.columns).toEqual([{ name: 'score', type: 'string' }]);
    expect(parsed.rows).toEqual([{ score: 0.9 }]);
    expect(parsed.logs).toEqual(['ok']);
    expect(parsed.metrics).toEqual({ accuracy: 0.9, note: 'holdout' });
    expect(parsed.modelId).toBe('model-1');
    expect(() => parseAnalysisResponse({ columns: [], rows: [{}, 2] })).toThrow(/not an object/);
  });

  it('posts the explicit request with bearer auth and parses the result', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      columns: [{ name: 'n', type: 'number' }],
      rows: [{ n: 60 }],
      logs: ['done'],
      metrics: { rows: 60 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const request = buildAnalysisRequest(rows, columns, { runtime: 'python', script: 'print(1)', scope: 'schema' });
    const result = await runAnalysisService('http://127.0.0.1:4317/run', 'secret-token', request, fetchImpl as typeof fetch);
    expect(result.rows).toEqual([{ n: 60 }]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:4317/run');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
    expect(JSON.parse(String(init.body))).toMatchObject({ runtime: 'python', data: { scope: 'schema', rowCount: 60 } });
  });

  it('maps transport and status failures to useful messages', async () => {
    const request = buildAnalysisRequest(rows, columns, { runtime: 'python', script: 'print(1)', scope: 'schema' });
    await expect(runAnalysisService('http://127.0.0.1:4317/run', '', request, (async () => {
      throw new Error('offline');
    }) as typeof fetch)).rejects.toThrow(/could not be reached/);
    await expect(runAnalysisService('http://127.0.0.1:4317/run', '', request, (async () =>
      new Response('denied', { status: 403 })) as unknown as typeof fetch)).rejects.toThrow(/403.*denied/);
  });
});

describe('reusable script snippets', () => {
  function storage() {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
    };
  }

  it('round-trips snippets without credentials or rows', () => {
    const target = storage();
    const snippet = makeSnippet('Server score', 'python', 'return rows', new Date('2026-12-07T00:00:00Z'));
    const next = upsertSnippet([], snippet);
    expect(saveScriptLibrary(next, target)).toBe(true);
    expect(target.data.get(SCRIPT_LIBRARY_KEY)).toContain('Server score');
    expect(target.data.get(SCRIPT_LIBRARY_KEY)).not.toContain('secret-token');
    expect(loadScriptLibrary(target)).toEqual(next);
    expect(removeSnippet(next, snippet.id)).toEqual([]);
  });

  it('ignores malformed stored libraries', () => {
    expect(parseScriptLibrary('{')).toEqual([]);
    expect(parseScriptLibrary(JSON.stringify([{ id: '', name: 'bad', script: '' }]))).toEqual([]);
  });
});

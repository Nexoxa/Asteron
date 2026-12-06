import { describe, expect, it, vi } from 'vitest';
import {
  AI_MODELS,
  DEFAULT_AI_MODEL,
  OPENROUTER_ENDPOINT,
  buildDatasetProfile,
  buildMessages,
  parseAiSuggestions,
  requestAiSuggestions,
} from '../src/lib/ai';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'Order', type: 'string' },
  { name: 'Region', type: 'string' },
  { name: 'Sales', type: 'number' },
  { name: 'Order Date', type: 'date' },
];

const rows: Row[] = [
  { Order: 'secret-order-001', Region: 'East', Sales: 10, 'Order Date': '2026-01-01' },
  { Order: 'secret-order-002', Region: 'East', Sales: 20, 'Order Date': '2026-01-02' },
  { Order: 'secret-order-003', Region: 'West', Sales: 30, 'Order Date': '2026-02-01' },
  { Order: 'secret-order-004', Region: 'West', Sales: 40, 'Order Date': '2026-02-02' },
];

describe('buildDatasetProfile', () => {
  it('sends aggregates but never row-level values from high-cardinality columns', () => {
    const profile = buildDatasetProfile(columns, rows, []);
    const payload = JSON.stringify(profile);
    expect(payload).not.toContain('secret-order-001');
    expect(profile.rows).toBe(4);
    const region = profile.columns.find((column) => column.name === 'Region');
    expect(region?.top).toEqual([
      { value: 'East', count: 2 },
      { value: 'West', count: 2 },
    ]);
    const order = profile.columns.find((column) => column.name === 'Order');
    expect(order?.top).toBeUndefined();
    expect(order?.distinct).toBe(4);
    const sales = profile.columns.find((column) => column.name === 'Sales');
    expect(sales).toMatchObject({ min: 10, max: 40, mean: 25, sd: 12.91 });
    const date = profile.columns.find((column) => column.name === 'Order Date');
    expect(date?.top?.map((entry) => entry.value)).toEqual(['2026-01-01', '2026-02-02']);
  });

  it('caps the column list and records the omitted count', () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ name: `C${index}`, type: 'number' as const }));
    const profile = buildDatasetProfile(many, [{ C0: 1 }]);
    expect(profile.columns).toHaveLength(24);
    expect(profile.omittedColumns).toBe(6);
  });

  it('includes only the titles of local suggestions', () => {
    const profile = buildDatasetProfile(columns, rows, [
      { id: 'a', kind: 'pattern', title: 'A title', detail: 'A detail', score: 1 },
    ]);
    expect(profile.localSuggestions).toEqual(['A title']);
    expect(JSON.stringify(profile)).not.toContain('A detail');
  });
});

describe('buildMessages', () => {
  it('instructs strict JSON and sends the profile as the user message', () => {
    const profile = buildDatasetProfile(columns, rows);
    const messages = buildMessages(profile);
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain('strict JSON');
    expect(messages[1].content).toBe(JSON.stringify(profile));
  });
});

describe('parseAiSuggestions', () => {
  it('accepts a plain object, fenced JSON and a bare array', () => {
    const one = parseAiSuggestions('{"suggestions":[{"title":"Compare regions","detail":"Use a bar chart."}]}');
    expect(one).toEqual([{ title: 'Compare regions', detail: 'Use a bar chart.' }]);
    const fenced = parseAiSuggestions('```json\n{"suggestions":[{"title":"Trend","detail":"Line chart."}]}\n```');
    expect(fenced[0].title).toBe('Trend');
    const array = parseAiSuggestions('[{"title":"Box plot","detail":"Compare spread."}]');
    expect(array[0].title).toBe('Box plot');
  });

  it('deduplicates, caps at five and drops invalid entries', () => {
    const items = Array.from({ length: 8 }, (_, index) => ({ title: `Idea ${index}`, detail: 'Detail' }));
    items.push({ title: 'Idea 0', detail: 'Duplicate' }, { title: '', detail: 'No title' } as any);
    const suggestions = parseAiSuggestions(JSON.stringify({ suggestions: items }));
    expect(suggestions).toHaveLength(5);
    expect(suggestions[0].title).toBe('Idea 0');
  });

  it('rejects responses without usable JSON', () => {
    expect(() => parseAiSuggestions('I think you should use a bar chart.')).toThrow(/did not return JSON/);
    expect(() => parseAiSuggestions('{"suggestions":[]}')).toThrow(/no usable suggestions/);
    expect(() => parseAiSuggestions('{"suggestions": [}')).toThrow(/malformed JSON/);
  });
});

describe('requestAiSuggestions', () => {
  const profile = buildDatasetProfile(columns, rows);

  it('posts the model, messages and key header without putting the key in the body', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"suggestions":[{"title":"Explore","detail":"Do this."}]}' } }],
      }),
    }));
    const result = await requestAiSuggestions(
      profile,
      { apiKey: 'sk-or-v1-test-key', model: DEFAULT_AI_MODEL },
      fetchMock as any
    );
    expect(result).toEqual([{ title: 'Explore', detail: 'Do this.' }]);
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).toBe(OPENROUTER_ENDPOINT);
    expect(init.headers.Authorization).toBe('Bearer sk-or-v1-test-key');
    expect(init.headers['X-Title']).toBe('Asteron');
    const body = JSON.parse(init.body);
    expect(body.model).toBe(DEFAULT_AI_MODEL);
    expect(body.messages).toHaveLength(2);
    expect(init.body).not.toContain('sk-or-v1-test-key');
    expect(init.body).not.toContain('secret-order-001');
    expect(AI_MODELS).toContain(DEFAULT_AI_MODEL);
  });

  it('reports an invalid key, missing credits and rate limits clearly', async () => {
    const response = (status: number, message: string) => ({
      ok: false,
      status,
      json: async () => ({ error: { message } }),
    });
    await expect(
      requestAiSuggestions(profile, { apiKey: 'bad', model: DEFAULT_AI_MODEL }, (async () =>
        response(401, 'No auth')) as any)
    ).rejects.toThrow(/rejected the API key/);
    await expect(
      requestAiSuggestions(profile, { apiKey: 'bad', model: DEFAULT_AI_MODEL }, (async () =>
        response(402, 'Insufficient credits')) as any)
    ).rejects.toThrow(/no remaining credits/);
    await expect(
      requestAiSuggestions(profile, { apiKey: 'bad', model: DEFAULT_AI_MODEL }, (async () =>
        response(429, 'Rate limited')) as any)
    ).rejects.toThrow(/rate-limited/);
  });

  it('rejects an empty key before making a request', async () => {
    const fetchMock = vi.fn();
    await expect(requestAiSuggestions(profile, { apiKey: '  ', model: DEFAULT_AI_MODEL }, fetchMock as any)).rejects.toThrow(
      /Enter an OpenRouter API key/
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an empty model response', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '' } }] }),
    }));
    await expect(
      requestAiSuggestions(profile, { apiKey: 'key', model: DEFAULT_AI_MODEL }, fetchMock as any)
    ).rejects.toThrow(/empty response/);
  });
});

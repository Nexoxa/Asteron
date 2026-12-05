import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCleanOps } from '../src/lib/clean';
import { parseCSV } from '../src/lib/csv';
import { applyPreparation, fetchSource, isDue, parseSourceText, refreshSummary } from '../src/lib/refresh';

describe('URL source refresh', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses CSV and JSON payloads', () => {
    const csv = parseSourceText('a,b\n1,2', 'Orders');
    expect(csv.columns.map((c) => c.name)).toEqual(['a', 'b']);
    const json = parseSourceText('[{"a":1},{"a":2}]', 'Orders');
    expect(json.rows.length).toBe(2);
    expect(json.columns.map((c) => c.name)).toEqual(['a']);
  });

  it('fetches the endpoint and reports HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('a,b\n1,2', { status: 200 })));
    const ds = await fetchSource({ url: 'https://example.com/orders.csv', intervalMinutes: 0, lastRefresh: 0 });
    expect(ds.rows.length).toBe(1);
    expect(ds.columns.map((c) => c.name)).toEqual(['a', 'b']);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    await expect(
      fetchSource({ url: 'https://example.com/orders.csv', intervalMinutes: 0, lastRefresh: 0 }),
    ).rejects.toThrow('HTTP 503');
  });

  it('re-applies the recorded cleansing and transform steps on refresh', () => {
    const source = parseCSV('name,amount\n Ada ,1\n ada ,2\n', 'Orders');
    const prepared = applyPreparation(
      source,
      [],
      [{ op: 'trim', column: 'name' }],
      [{ op: 'math', column: 'amount', formula: 'multiply', value: '2', name: 'Amount ×2' }],
    );
    expect(prepared.rows.map((row) => [row.name, row['Amount ×2']])).toEqual([
      ['Ada', 2],
      ['ada', 4],
    ]);
    expect(prepared.cleansing).toHaveLength(1);
    expect(prepared.transforms).toHaveLength(1);
  });

  it('keeps the recorded steps when refreshing a prepared dataset', () => {
    const source = applyCleanOps(parseCSV('city\n Paris \n', 'Orders'), [{ op: 'trim', column: 'city' }]).dataset;
    const prepared = applyPreparation(source, [], source.cleansing, [{ op: 'sort', column: 'city', direction: 'asc' }]);
    expect(prepared.columns.map((c) => c.name)).toEqual(['city']);
    expect(prepared.rows.map((row) => row.city)).toEqual(['Paris']);
  });

  it('is due only after the interval passes, never in manual mode', () => {
    const now = 1_000_000_000;
    expect(isDue({ url: 'https://a', intervalMinutes: 0, lastRefresh: 0 }, now)).toBe(false);
    expect(isDue({ url: 'https://a', intervalMinutes: 5, lastRefresh: now - 4 * 60_000 }, now)).toBe(false);
    expect(isDue({ url: 'https://a', intervalMinutes: 5, lastRefresh: now - 5 * 60_000 }, now)).toBe(true);
    expect(refreshSummary({ url: 'https://api.example.com/x.csv', intervalMinutes: 15, lastRefresh: 0 })).toBe(
      'api.example.com · every 15 min',
    );
    expect(refreshSummary({ url: 'https://api.example.com/x.csv', intervalMinutes: 0, lastRefresh: 0 })).toBe(
      'api.example.com · manual refresh',
    );
  });
});

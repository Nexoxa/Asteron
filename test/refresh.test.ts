import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCleanOps } from '../src/lib/clean';
import { parseCSV } from '../src/lib/csv';
import {
  appendDataset,
  applyPreparation,
  createUrlSource,
  fetchSource,
  isDue,
  liveState,
  parseSourceText,
  readUrlSource,
  refreshSummary,
  retryDelaySeconds,
} from '../src/lib/refresh';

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
    const ds = await fetchSource(createUrlSource('https://example.com/orders.csv'));
    expect(ds.rows.length).toBe(1);
    expect(ds.columns.map((c) => c.name)).toEqual(['a', 'b']);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    await expect(fetchSource(createUrlSource('https://example.com/orders.csv'))).rejects.toThrow('HTTP 503');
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

  it('migrates minute-based documents to seconds', () => {
    const migrated = readUrlSource({ url: 'https://a', intervalMinutes: 5, lastRefresh: 100 })!;
    expect(migrated.intervalSeconds).toBe(300);
    expect(migrated.mode).toBe('replace');
    expect(migrated.maxRows).toBe(50_000);
    expect(readUrlSource({ url: 'https://a', intervalSeconds: 15, paused: true, mode: 'append', keyColumn: 'id', maxRows: 100, failures: 2 })!).toMatchObject({
      intervalSeconds: 15,
      paused: true,
      mode: 'append',
      keyColumn: 'id',
      maxRows: 100,
      failures: 2,
    });
    expect(readUrlSource({})).toBeNull();
  });

  it('is due after the interval, honours pause and backs off after failures', () => {
    const now = 1_000_000_000;
    const base = { ...createUrlSource('https://a', now), intervalSeconds: 5, lastRefresh: now - 4_000 };
    expect(isDue({ ...base, intervalSeconds: 0 }, now)).toBe(false);
    expect(isDue(base, now)).toBe(false);
    expect(isDue({ ...base, lastRefresh: now - 5_000 }, now)).toBe(true);
    expect(isDue({ ...base, paused: true }, now + 60_000)).toBe(false);
    expect(
      isDue({ ...base, lastRefresh: 0, lastAttempt: now - 8_000, failures: 1 }, now),
    ).toBe(false);
    expect(
      isDue({ ...base, lastRefresh: 0, lastAttempt: now - 11_000, failures: 1 }, now),
    ).toBe(true);
    expect(retryDelaySeconds({ ...base, failures: 0 })).toBe(5);
    expect(retryDelaySeconds({ ...base, failures: 1 })).toBe(10);
    expect(retryDelaySeconds({ ...base, failures: 10 })).toBe(120);
  });

  it('reports live, stale, paused and failed states with a readable summary', () => {
    const now = 1_000_000_000;
    const source = { ...createUrlSource('https://api.example.com/x.csv', now), intervalSeconds: 5, lastRefresh: now - 3_000 };
    expect(liveState(source, now)).toBe('live');
    expect(refreshSummary(source, now)).toBe('api.example.com · live every 5s · updated 3s ago');
    expect(liveState({ ...source, paused: true }, now)).toBe('paused');
    expect(liveState({ ...source, failures: 1 }, now)).toBe('error');
    expect(refreshSummary({ ...source, failures: 2, lastRefresh: now - 20_000 }, now)).toBe(
      'api.example.com · 2 failed · last data 20s ago',
    );
    expect(liveState({ ...source, lastRefresh: now - 40_000 }, now)).toBe('stale');
    expect(refreshSummary({ ...source, lastRefresh: now - 40_000 }, now)).toBe(
      'api.example.com · stale · last data 40s ago',
    );
    expect(liveState({ ...source, intervalSeconds: 0 }, now)).toBe('manual');
    expect(liveState({ ...source, lastRefresh: 0 }, now)).toBe('waiting');
    expect(refreshSummary({ ...source, lastRefresh: 0 }, now)).toBe(
      'api.example.com · waiting for first fetch',
    );
  });
});

describe('append and buffer', () => {
  const base = parseCSV('id,temp\n1,20\n2,21\n', 'Sensors');
  const incoming = parseCSV('id,temp\n2,99\n3,22\n', 'Sensors');

  it('appends new rows and skips duplicate keys', () => {
    const merged = appendDataset(base, incoming, 'id', 100);
    expect(merged.added).toBe(1);
    expect(merged.skipped).toBe(1);
    expect(merged.dropped).toBe(0);
    expect(merged.dataset.rows.map((row) => [row.id, row.temp])).toEqual([
      [1, 20],
      [2, 21],
      [3, 22],
    ]);
    expect(new Set(merged.dataset.rows.map((row) => row.__id)).size).toBe(3);
  });

  it('appends all rows when no key is chosen', () => {
    const merged = appendDataset(base, incoming, '', 100);
    expect(merged.added).toBe(2);
    expect(merged.skipped).toBe(0);
    expect(merged.dataset.rows).toHaveLength(4);
  });

  it('keeps the newest rows and reports dropped rows at the cap', () => {
    const merged = appendDataset(base, incoming, '', 2);
    expect(merged.dropped).toBe(2);
    expect(merged.dataset.rows.map((row) => row.id)).toEqual([2, 3]);
  });

  it('adds columns introduced by the incoming payload', () => {
    const wide = parseCSV('id,pressure\n3,1.2\n', 'Sensors');
    const merged = appendDataset(base, wide, 'id', 100);
    expect(merged.dataset.columns.map((column) => column.name)).toEqual(['id', 'temp', 'pressure']);
    expect(merged.dataset.rows[2].pressure).toBe(1.2);
    expect(merged.dataset.rows[0].pressure).toBeUndefined();
  });
});

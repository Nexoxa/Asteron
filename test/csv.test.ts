import { describe, expect, it } from 'vitest';
import { parseCSV, parseJSONRecords, toCSV } from '../src/lib/csv';
import type { Column, Row } from '../src/lib/types';

describe('CSV and JSON import', () => {
  it('parses quoted commas, escaped quotes and infers types', () => {
    const dataset = parseCSV(
      'Region,Sales,Date,Note\n"East, North",100,2024-01-01,"He said ""hi"""\nWest,200,2024-02-01,plain',
      'Orders'
    );

    expect(dataset.name).toBe('Orders');
    expect(dataset.columns.map((column) => column.type)).toEqual(['string', 'number', 'date', 'string']);
    expect(dataset.rows).toHaveLength(2);
    expect(dataset.rows[0]['Region']).toBe('East, North');
    expect(dataset.rows[0].Note).toBe('He said "hi"');
    expect(dataset.rows[1].Sales).toBe(200);
    expect(dataset.rows[0].__id).toBe(0);
  });

  it('parses tab-separated data', () => {
    const dataset = parseCSV('A\tB\n1\t2\n3\t4');
    expect(dataset.columns.map((column) => column.type)).toEqual(['number', 'number']);
    expect(dataset.rows[1]).toMatchObject({ A: 3, B: 4 });
  });

  it('parses JSON record arrays and wrapped data envelopes', () => {
    const dataset = parseJSONRecords(
      JSON.stringify([
        { id: 1, when: '2024-01-01', label: 'a' },
        { id: 2, when: '2024-02-01', label: 'b' },
      ])
    );
    expect(dataset.columns.find((column) => column.name === 'id')?.type).toBe('number');
    expect(dataset.columns.find((column) => column.name === 'when')?.type).toBe('date');
    expect(dataset.rows[1]).toMatchObject({ id: 2, label: 'b' });

    const wrapped = parseJSONRecords('{"data":[{"x":1},{"x":2}]}');
    expect(wrapped.rows).toHaveLength(2);
    expect(wrapped.rows[0].x).toBe(1);
  });

  it('escapes values when exporting CSV', () => {
    const columns: Column[] = [{ name: 'A', type: 'string' }];
    const rows: Row[] = [{ A: 'x,y' }, { A: 'a"b' }];
    expect(toCSV(columns, rows)).toBe('A\n"x,y"\n"a""b"');
  });

  it('rejects empty input and malformed JSON', () => {
    expect(() => parseCSV(' \n ')).toThrow('empty');
    expect(() => parseCSV('A,B\n')).toThrow('No data rows');
    expect(() => parseJSONRecords('{"nope":1}')).toThrow('Expected a JSON array');
  });
});

import { describe, expect, it } from 'vitest';
import { computeFormula, inferColumnType, parseFormula } from '../src/lib/formula';
import type { Column, Row } from '../src/lib/types';

const columns: Column[] = [
  { name: 'A', type: 'number' },
  { name: 'B', type: 'number' },
  { name: 'Name', type: 'string' },
  { name: 'Date', type: 'date' },
];

const rows: Row[] = [
  { A: 2, B: 3, Name: 'Alpha', Date: '2024-01-15' },
  { A: 5, B: 4, Name: ' beta ', Date: '2024-02-20' },
];

describe('formula engine', () => {
  it('evaluates arithmetic with precedence and bracketed column names', () => {
    const result = computeFormula(rows, columns, '[A] * [B] + 1');
    expect(result.error).toBeUndefined();
    expect(result.type).toBe('number');
    expect(result.values).toEqual([7, 21]);
  });

  it('supports conditional and coalesce expressions', () => {
    const result = computeFormula(rows, columns, 'IF([A] > 3, "high", "low")');
    expect(result.values).toEqual(['low', 'high']);
    expect(result.type).toBe('string');

    const coalesced = computeFormula(rows, columns, 'COALESCE(NULL, UPPER(TRIM([Name])))');
    expect(coalesced.values).toEqual(['ALPHA', 'BETA']);
  });

  it('supports text, numeric and date functions', () => {
    expect(computeFormula(rows, columns, 'ROUND([A] / [B], 2)').values).toEqual([0.67, 1.25]);
    expect(computeFormula(rows, columns, 'CONCAT(UPPER(TRIM([Name])), "!")').values).toEqual(['ALPHA!', 'BETA!']);
    expect(computeFormula(rows, columns, 'YEAR([Date]) * 100 + MONTH([Date])').values).toEqual([202401, 202402]);
    expect(computeFormula(rows, columns, 'DATE(2024, 3, 4)').values).toEqual(['2024-03-04', '2024-03-04']);
  });

  it('reports unknown columns and syntax errors without throwing', () => {
    const missing = computeFormula(rows, columns, '[Missing] + 1');
    expect(missing.error).toContain('Unknown column [Missing]');
    expect(missing.values).toEqual([]);

    const syntax = computeFormula(rows, columns, '[A] +');
    expect(syntax.error).toBeTruthy();

    const unknownFunction = computeFormula(rows, columns, 'NOPE([A])');
    expect(unknownFunction.error).toContain('Unknown function NOPE');
  });

  it('parses field references and infers result types', () => {
    const parsed = parseFormula('[A] + [B] * 2');
    expect([...parsed.fields].sort()).toEqual(['A', 'B']);
    expect(inferColumnType([1, 2, 3])).toBe('number');
    expect(inferColumnType(['2024-01-01', '2024-02-01'])).toBe('date');
    expect(inferColumnType(['a', 'b'])).toBe('string');
    expect(inferColumnType([])).toBe('string');
  });
});

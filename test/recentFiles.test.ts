import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { MAX_RECENT, parseRecent, addRecent, removeRecent } = require('../electron/recentFiles.cjs') as {
  MAX_RECENT: number;
  parseRecent: (raw: unknown) => string[];
  addRecent: (list: unknown, filePath: string) => string[];
  removeRecent: (list: unknown, filePath: string) => string[];
};

describe('recent analyses', () => {
  it('parses a saved list and ignores damaged or duplicate entries', () => {
    expect(parseRecent('not json')).toEqual([]);
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent('{"file":"C:\\\\a.asteron"}')).toEqual([]);
    expect(parseRecent(['C:\\one.asteron', 'c:\\ONE.asteron', '', 42, '  ', 'C:\\two.asteron'])).toEqual([
      'C:\\one.asteron',
      'C:\\two.asteron',
    ]);
    expect(parseRecent('\uFEFF["C:\\\\bom.asteron"]')).toEqual(['C:\\bom.asteron']);
  });

  it('moves a path to the front and keeps the list bounded', () => {
    expect(addRecent([], 'C:\\Work\\sales.asteron')).toEqual(['C:\\Work\\sales.asteron']);
    expect(addRecent(['C:\\b.asteron', 'C:\\a.asteron'], 'C:\\A.asteron')).toEqual([
      'C:\\A.asteron',
      'C:\\b.asteron',
    ]);
    const many = Array.from({ length: MAX_RECENT + 4 }, (_, index) => `C:\\${index}.asteron`);
    expect(addRecent(many, 'C:\\new.asteron')).toHaveLength(MAX_RECENT);
    expect(addRecent(many, 'C:\\new.asteron')[0]).toBe('C:\\new.asteron');
    expect(addRecent([], '   ')).toEqual([]);
  });

  it('removes one path without touching the others', () => {
    expect(removeRecent(['C:\\a.asteron', 'C:\\b.asteron'], 'c:\\A.ASTERON')).toEqual(['C:\\b.asteron']);
    expect(removeRecent([], 'C:\\a.asteron')).toEqual([]);
  });
});

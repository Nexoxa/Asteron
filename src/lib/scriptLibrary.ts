import type { AnalysisRuntime } from './analysisService';

/**
 * Small local library for reusable analytical snippets. It stores the script
 * text and runtime only; credentials and data never enter storage.
 */

export type ScriptSnippet = {
  id: string;
  name: string;
  runtime: AnalysisRuntime;
  script: string;
  savedAt: string;
};

export const SCRIPT_LIBRARY_KEY = 'asteron.script-library';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storageOrNull(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function parseScriptLibrary(raw: string | null): ScriptSnippet[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry))
    .map((entry): ScriptSnippet => ({
      id: typeof entry.id === 'string' ? entry.id : '',
      name: typeof entry.name === 'string' ? entry.name : '',
      runtime:
        entry.runtime === 'r' || entry.runtime === 'enterprise-r' || entry.runtime === 'python'
          ? entry.runtime
          : 'python',
      script: typeof entry.script === 'string' ? entry.script : '',
      savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : '',
    }))
    .filter((entry) => entry.id && entry.name && entry.script)
    .slice(0, 50);
}

export function loadScriptLibrary(storage?: StorageLike | null): ScriptSnippet[] {
  const target = storageOrNull(storage);
  if (!target) return [];
  try {
    return parseScriptLibrary(target.getItem(SCRIPT_LIBRARY_KEY));
  } catch {
    return [];
  }
}

export function saveScriptLibrary(snippets: ScriptSnippet[], storage?: StorageLike | null): boolean {
  const target = storageOrNull(storage);
  if (!target) return false;
  try {
    target.setItem(SCRIPT_LIBRARY_KEY, JSON.stringify(snippets.slice(0, 50)));
    return true;
  } catch {
    return false;
  }
}

export function makeSnippet(name: string, runtime: AnalysisRuntime, script: string, now = new Date()): ScriptSnippet {
  const clean = name.trim();
  if (!clean) throw new Error('Give the snippet a name.');
  if (!script.trim()) throw new Error('The snippet is empty.');
  return {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: clean.slice(0, 80),
    runtime,
    script,
    savedAt: now.toISOString(),
  };
}

export function upsertSnippet(snippets: ScriptSnippet[], snippet: ScriptSnippet): ScriptSnippet[] {
  return [snippet, ...snippets.filter((entry) => entry.id !== snippet.id)].slice(0, 50);
}

export function removeSnippet(snippets: ScriptSnippet[], id: string): ScriptSnippet[] {
  return snippets.filter((entry) => entry.id !== id);
}

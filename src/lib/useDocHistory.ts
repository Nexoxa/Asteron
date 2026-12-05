import { useReducer, useRef, useState } from 'react';
import type { AlertRule, Dataset, DocumentParameter, Page } from './types';

export type DocSnapshot = {
  dataset: Dataset;
  pages: Page[];
  parameters: DocumentParameter[];
  alerts: AlertRule[];
  // Reference tables loaded beside the analysis table; the append step unions
  // their rows into the prepared table without changing the pages.
  tables: Dataset[];
};

type SnapshotInput = {
  dataset: Dataset;
  pages: Page[];
  parameters?: DocumentParameter[];
  alerts?: AlertRule[];
  tables?: Dataset[];
};

function withDefaults(snapshot: SnapshotInput): DocSnapshot {
  return {
    dataset: snapshot.dataset,
    pages: snapshot.pages,
    parameters: snapshot.parameters ?? [],
    alerts: snapshot.alerts ?? [],
    tables: snapshot.tables ?? [],
  };
}

export function useDocHistory(initial: SnapshotInput) {
  const [doc, setDoc] = useState<DocSnapshot>(() => withDefaults(initial));
  const docRef = useRef(doc);
  const undoRef = useRef<DocSnapshot[]>([]);
  const redoRef = useRef<DocSnapshot[]>([]);
  const lastKeyRef = useRef<{ key: string; at: number } | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const apply = (next: DocSnapshot) => {
    docRef.current = next;
    setDoc(next);
  };

  const commit = (patch: Partial<DocSnapshot>, key?: string) => {
    const prev = docRef.current;
    const next = withDefaults({
      dataset: patch.dataset ?? prev.dataset,
      pages: patch.pages ?? prev.pages,
      parameters: patch.parameters ?? prev.parameters,
      alerts: patch.alerts ?? prev.alerts,
      tables: patch.tables ?? prev.tables,
    });
    if (
      next.dataset === prev.dataset &&
      next.pages === prev.pages &&
      next.parameters === prev.parameters &&
      next.alerts === prev.alerts &&
      next.tables === prev.tables
    ) {
      return false;
    }
    const now = Date.now();
    const coalesce = !!key && lastKeyRef.current?.key === key && now - lastKeyRef.current.at < 800;
    if (!coalesce) {
      undoRef.current = [...undoRef.current.slice(-49), prev];
      redoRef.current = [];
    }
    lastKeyRef.current = key ? { key, at: now } : null;
    apply(next);
    bump();
    return true;
  };

  const commitPages = (updater: (pages: Page[]) => Page[], key?: string) => {
    const next = updater(docRef.current.pages);
    if (next === docRef.current.pages) return false;
    return commit({ pages: next }, key);
  };

  const reset = (next: SnapshotInput) => {
    undoRef.current = [];
    redoRef.current = [];
    lastKeyRef.current = null;
    apply(withDefaults(next));
    bump();
  };

  const undo = () => {
    const stack = undoRef.current;
    if (!stack.length) return null;
    const target = stack[stack.length - 1];
    undoRef.current = stack.slice(0, -1);
    redoRef.current = [docRef.current, ...redoRef.current].slice(0, 50);
    lastKeyRef.current = null;
    apply(target);
    bump();
    return target;
  };

  const redo = () => {
    const stack = redoRef.current;
    if (!stack.length) return null;
    const target = stack[0];
    redoRef.current = stack.slice(1);
    undoRef.current = [...undoRef.current.slice(-49), docRef.current];
    lastKeyRef.current = null;
    apply(target);
    bump();
    return target;
  };

  return {
    doc,
    commit,
    commitPages,
    reset,
    undo,
    redo,
    canUndo: undoRef.current.length > 0,
    canRedo: redoRef.current.length > 0,
  };
}

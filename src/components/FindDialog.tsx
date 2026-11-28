import { useEffect, useMemo, useRef, useState } from 'react';
import type { Column, Page } from '../lib/types';

export type FindAction = {
  label: string;
  detail?: string;
  run: () => void;
};

type Props = {
  pages: Page[];
  columns: Column[];
  actions: FindAction[];
  onNavigatePage: (id: string) => void;
  onNavigateViz: (pageId: string, vizId: string) => void;
  onNavigateColumn: (name: string) => void;
  onClose: () => void;
};

type Result = {
  id: string;
  kind: 'Page' | 'Visualization' | 'Column' | 'Action';
  title: string;
  detail: string;
  run: () => void;
};

export default function FindDialog({ pages, columns, actions, onNavigatePage, onNavigateViz, onNavigateColumn, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const all = useMemo<Result[]>(() => {
    const out: Result[] = [];
    for (const page of pages) {
      out.push({
        id: `page-${page.id}`,
        kind: 'Page',
        title: page.title,
        detail: `${page.vizzes.length} visualization${page.vizzes.length === 1 ? '' : 's'}`,
        run: () => onNavigatePage(page.id),
      });
      for (const viz of page.vizzes) {
        out.push({
          id: `viz-${page.id}-${viz.id}`,
          kind: 'Visualization',
          title: viz.title,
          detail: `Page: ${page.title} · ${viz.type}`,
          run: () => onNavigateViz(page.id, viz.id),
        });
      }
    }
    for (const column of columns) {
      out.push({
        id: `col-${column.name}`,
        kind: 'Column',
        title: column.name,
        detail: `${column.type}${column.calculated ? ' · calculated' : ''}`,
        run: () => onNavigateColumn(column.name),
      });
    }
    for (const action of actions) {
      out.push({
        id: `action-${action.label}`,
        kind: 'Action',
        title: action.label,
        detail: action.detail ?? 'Command',
        run: action.run,
      });
    }
    return out;
  }, [pages, columns, actions, onNavigatePage, onNavigateViz, onNavigateColumn]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? all.filter((result) => `${result.title} ${result.detail} ${result.kind}`.toLowerCase().includes(needle))
      : all.filter((result) => result.kind === 'Action' || result.kind === 'Page');
    const order: Record<Result['kind'], number> = { Action: 0, Page: 1, Visualization: 2, Column: 3 };
    return filtered.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 28);
  }, [all, query]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    const node = listRef.current?.querySelector(`[data-find-index="${index}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const run = (result: Result | undefined) => {
    if (!result) return;
    onClose();
    result.run();
  };

  return (
    <div className="find-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="find-panel" role="dialog" aria-label="Find">
        <div className="find-input-row">
          <span className="find-icon">⌕</span>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find pages, visualizations, columns, or commands…"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                run(results[index]);
              }
            }}
          />
          <span className="find-hint">↕ select · ↵ open · esc close</span>
        </div>
        <div className="find-results" ref={listRef}>
          {results.map((result, i) => (
            <button
              key={result.id}
              data-find-index={i}
              className={`find-result ${i === index ? 'active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(result)}
            >
              <span className={`find-kind ${result.kind.toLowerCase()}`}>{result.kind}</span>
              <span className="find-body">
                <span className="find-title">{result.title}</span>
                <span className="find-detail">{result.detail}</span>
              </span>
              <span className="find-enter">↵</span>
            </button>
          ))}
          {!results.length && <div className="find-empty">No pages, visualizations, columns or commands match “{query}”.</div>}
        </div>
        <div className="find-foot">
          <span>{all.length.toLocaleString()} searchable items</span>
          <span>Pages · Visualizations · Columns · Commands</span>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { exploreRecommendations, recommendationKindLabel, type Recommendation } from '../lib/explore';
import {
  AI_MODELS,
  buildDatasetProfile,
  requestAiSuggestions,
  type AiSuggestion,
} from '../lib/ai';
import type { Column, Row, SideTab, VizSpec } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  editing: boolean;
  aiKey: string;
  aiModel: string;
  onAiKey: (key: string) => void;
  onAiModel: (model: string) => void;
  onAddViz: (viz: Omit<VizSpec, 'id'>) => void;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

function KindIcon({ kind }: { kind: Recommendation['kind'] }) {
  const glyph = kind === 'relationship' ? '⇄' : kind === 'pattern' ? '◈' : kind === 'quality' ? '⚑' : '▦';
  return <span className={`explore-kind ${kind}`}>{glyph}</span>;
}

export default function ExplorePanel({
  rows,
  columns,
  editing,
  aiKey,
  aiModel,
  onAiKey,
  onAiModel,
  onAddViz,
  onTab,
  onClose,
}: Props) {
  const recommendations = useMemo(() => exploreRecommendations(columns, rows), [columns, rows]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[]>([]);
  const visualizations = recommendations.filter((item) => item.viz).length;

  const generate = async () => {
    if (!aiKey.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const profile = buildDatasetProfile(columns, rows, recommendations);
      const result = await requestAiSuggestions(profile, { apiKey: aiKey, model: aiModel });
      setAiSuggestions(result);
    } catch (reason) {
      setAiSuggestions([]);
      setError((reason as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <aside className="filter-panel data-panel explore-panel">
      <SideTabs active="explore" onTab={onTab} onClose={onClose} />
      <div className="fp-subhead">
        <span className="fp-title">Explore</span>
        <span className="fp-count">
          {recommendations.length} suggestion{recommendations.length === 1 ? '' : 's'} · {rows.length.toLocaleString()} rows
        </span>
      </div>
      <div className="fp-body">
        <section className="explore-ai" aria-label="AI suggestions">
          <div className="explore-ai-head">
            <span className="explore-ai-title">AI suggestions</span>
            <span className="explore-ai-badge">OpenRouter · optional</span>
          </div>
          <p className="explore-ai-note">
            Bring your own OpenRouter key to ask a model for extra exploration ideas. The key stays in this tab's
            memory, is sent only to openrouter.ai, and is included in no document. Only the aggregate profile below
            leaves the page — never rows.
          </p>
          <label className="explore-ai-field">
            <span>OpenRouter API key</span>
            <input
              type="password"
              value={aiKey}
              onChange={(event) => {
                onAiKey(event.target.value);
                setError('');
              }}
              placeholder="sk-or-v1-…"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div className="explore-ai-row">
            <label className="explore-ai-field">
              <span>Model</span>
              <select value={aiModel} onChange={(event) => onAiModel(event.target.value)}>
                {AI_MODELS.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="tbtn primary"
              onClick={generate}
              disabled={sending || !aiKey.trim()}
              title={aiKey.trim() ? 'Send the aggregate profile to OpenRouter' : 'Enter an OpenRouter API key first'}
            >
              {sending ? 'Asking…' : 'Generate with AI'}
            </button>
            {aiKey && (
              <button
                className="tbtn"
                onClick={() => {
                  onAiKey('');
                  setAiSuggestions([]);
                  setError('');
                }}
                title="Remove the key from this tab"
              >
                Clear key
              </button>
            )}
          </div>
          <p className="explore-ai-scope">
            Sends {Math.min(columns.length, 24)} column profile{columns.length === 1 ? '' : 's'} · no rows · key kept in
            memory only
          </p>
          {error && (
            <p className="explore-ai-error" role="alert">
              {error}
            </p>
          )}
          {aiSuggestions.length > 0 && (
            <>
              <ol className="explore-ai-list">
                {aiSuggestions.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong> — {item.detail}
                  </li>
                ))}
              </ol>
              <p className="explore-ai-scope">Model suggestions, not computed results — verify them before acting.</p>
            </>
          )}
        </section>

        <p className="fp-note">
          Local recommendations from the current filtered rows — column types, cardinality, correlation, group
          differences, missing values and outliers. Nothing is sent anywhere unless you use the AI section above.{' '}
          {visualizations
            ? 'Each chart suggestion can be added to this page in one step.'
            : 'No chart suggestions for this scope.'}
        </p>

        {recommendations.length === 0 ? (
          <div className="data-empty">No recommendations for this scope.</div>
        ) : (
          <ul className="explore-list">
            {recommendations.map((item) => (
              <li key={item.id} className={`explore-item ${item.kind}`}>
                <div className="explore-head">
                  <KindIcon kind={item.kind} />
                  <div>
                    <div className="explore-kind-label">{recommendationKindLabel(item.kind)}</div>
                    <div className="explore-title">{item.title}</div>
                  </div>
                </div>
                <p className="explore-detail">{item.detail}</p>
                {item.viz && (
                  <button
                    className="tbtn primary explore-add"
                    disabled={!editing}
                    title={editing ? 'Add this visualization to the active page' : 'Switch to Editing to add visualizations'}
                    onClick={() => onAddViz(item.viz!)}
                  >
                    ＋ Add to page
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

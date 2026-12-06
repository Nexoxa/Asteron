import { useMemo } from 'react';
import { exploreRecommendations, recommendationKindLabel, type Recommendation } from '../lib/explore';
import type { Column, Row, SideTab, VizSpec } from '../lib/types';
import SideTabs from './SideTabs';

type Props = {
  rows: Row[];
  columns: Column[];
  editing: boolean;
  onAddViz: (viz: Omit<VizSpec, 'id'>) => void;
  onTab: (tab: SideTab) => void;
  onClose: () => void;
};

function KindIcon({ kind }: { kind: Recommendation['kind'] }) {
  const glyph = kind === 'relationship' ? '⇄' : kind === 'pattern' ? '◈' : kind === 'quality' ? '⚑' : '▦';
  return <span className={`explore-kind ${kind}`}>{glyph}</span>;
}

export default function ExplorePanel({ rows, columns, editing, onAddViz, onTab, onClose }: Props) {
  const recommendations = useMemo(() => exploreRecommendations(columns, rows), [columns, rows]);
  const visualizations = recommendations.filter((item) => item.viz).length;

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
        <p className="fp-note">
          Local recommendations from the current filtered rows — column types, cardinality, correlation,
          group differences, missing values and outliers. Nothing is sent anywhere. {visualizations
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

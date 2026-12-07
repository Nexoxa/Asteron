import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import { numericColumns, numericValues, stdDev } from '../lib/stats';
import {
  CLUSTER_METHODS,
  LINKAGES,
  fitClusters,
  type ClusterModel,
  type ClusteringMethod,
  type Linkage,
} from '../lib/clustering';

type Props = { rows: Row[]; columns: Column[] };

const MAX_FEATURES = 6;
const COLORS = ['#2ba3ae', '#b03a2e', '#7a5ea8', '#c98a1b', '#4f8a4f', '#3c6e9e', '#a0522d'];

function num(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 0.001)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function signed(value: number, digits = 2): string {
  return `${value > 0 ? '+' : ''}${num(value, digits)}`;
}

function colour(cluster: number): string {
  return cluster < 0 ? '#aeb7c0' : COLORS[cluster % COLORS.length];
}

function featureCandidates(rows: Row[], numeric: string[]): string[] {
  const ignored = /^(id|.* id|.*code|lat|latitude|lon|longitude|zip|postal|phone|year)$/i;
  const scored = numeric
    .filter((name) => !ignored.test(name))
    .map((name) => {
      const values = numericValues(rows, name);
      if (values.length < 2) return { name, score: 0 };
      const average = values.reduce((sum, value) => sum + value, 0) / values.length;
      const spread = stdDev(values);
      return { name, score: average !== 0 ? spread / Math.abs(average) : spread };
    })
    .filter((entry) => entry.score > 1e-9)
    .sort((a, b) => b.score - a.score);
  const chosen = scored.slice(0, 4).map((entry) => entry.name);
  return chosen.length >= 2 ? chosen : numeric.slice(0, Math.min(4, numeric.length));
}

function ClusterScatter({ model }: { model: ClusterModel }) {
  if (!model.pca || !model.pca.scores.length) return <div className="stat-empty-note">No PCA projection to plot.</div>;
  const width = 300;
  const height = 176;
  const pad = 22;
  const scores = model.pca.scores;
  const xs = scores.map((point) => point.x);
  const ys = scores.map((point) => point.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const px = (value: number) => pad + ((value - x0) / (x1 - x0 || 1)) * (width - pad * 2);
  const py = (value: number) => height - pad - ((value - y0) / (y1 - y0 || 1)) * (height - pad * 2);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Rows projected on the first two principal components, coloured by cluster"
    >
      <rect x={pad} y={pad} width={width - pad * 2} height={height - pad * 2} fill="#fbfcfd" stroke="#e1e4e9" />
      {x0 <= 0 && x1 >= 0 && <line x1={px(0)} x2={px(0)} y1={pad} y2={height - pad} stroke="#eef2f5" />}
      {y0 <= 0 && y1 >= 0 && <line x1={pad} x2={width - pad} y1={py(0)} y2={py(0)} stroke="#eef2f5" />}
      {scores.map((point, index) => {
        const cluster = model.assignments[index];
        if (cluster < 0) {
          return (
            <g key={index} stroke="#aeb7c0" strokeWidth={1}>
              <line x1={px(point.x) - 1.6} x2={px(point.x) + 1.6} y1={py(point.y) - 1.6} y2={py(point.y) + 1.6} />
              <line x1={px(point.x) - 1.6} x2={px(point.x) + 1.6} y1={py(point.y) + 1.6} y2={py(point.y) - 1.6} />
              <title>{`Row ${model.rowIds[index]} · noise`}</title>
            </g>
          );
        }
        return (
          <circle
            key={index}
            cx={px(point.x)}
            cy={py(point.y)}
            r={2.4}
            fill={colour(cluster)}
            fillOpacity={0.72}
          >
            <title>{`Row ${model.rowIds[index]} · cluster ${cluster + 1}`}</title>
          </circle>
        );
      })}
      <text x={width - pad} y={height - 6} fontSize={8.5} fill="#7a838f" textAnchor="end">
        PC1 · {Math.round((model.pca.explained[0] ?? 0) * 100)}%
      </text>
      <text x={3} y={pad - 7} fontSize={8.5} fill="#7a838f">
        PC2 · {Math.round((model.pca.explained[1] ?? 0) * 100)}%
      </text>
    </svg>
  );
}

export default function UnsupervisedAnalysis({ rows, columns }: Props) {
  const numeric = useMemo(() => numericColumns(columns), [columns]);
  const defaults = useMemo(() => featureCandidates(rows, numeric), [rows, numeric]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [method, setMethod] = useState<ClusteringMethod>('kmeans');
  const [k, setK] = useState(3);
  const [linkage, setLinkage] = useState<Linkage>('ward');
  const [eps, setEps] = useState('');
  const [minPoints, setMinPoints] = useState(5);
  const [standardize, setStandardize] = useState(true);

  const features = (picked ?? defaults).filter((name) => numeric.includes(name)).slice(0, MAX_FEATURES);
  const featureKey = features.join('|');
  const epsValue = eps.trim() !== '' && Number(eps) > 0 ? Number(eps) : null;

  const results = useMemo(() => {
    if (features.length < 2) {
      return [{ method, model: null as ClusterModel | null, error: 'Choose at least two features.' }];
    }
    return CLUSTER_METHODS.map((entry) => {
      try {
        return {
          method: entry.id,
          model: fitClusters(rows, features, {
            method: entry.id,
            k,
            linkage,
            eps: epsValue,
            minPoints,
            standardize,
            seed: 42,
          }),
          error: null as string | null,
        };
      } catch (error) {
        return {
          method: entry.id,
          model: null as ClusterModel | null,
          error: error instanceof Error ? error.message : 'The model could not be fitted.',
        };
      }
    });
  }, [rows, featureKey, method, k, linkage, epsValue, minPoints, standardize]);

  const selected = results.find((entry) => entry.method === method) ?? results[0];
  const model = selected?.model ?? null;
  const scored = results.filter((entry) => entry.model?.silhouette !== null && entry.model?.silhouette !== undefined);
  const best =
    scored.length > 0
      ? scored.reduce((winner, entry) =>
          (entry.model!.silhouette ?? -1) > (winner.model!.silhouette ?? -1) ? entry : winner
        )
      : null;
  const bestMethod = best?.method ?? null;

  const toggle = (name: string) => {
    const current = features.includes(name)
      ? features.filter((entry) => entry !== name)
      : features.length < MAX_FEATURES
        ? [...features, name]
        : features;
    setPicked(current);
  };

  if (numeric.length < 2) {
    return (
      <section className="stat-clusters" aria-label="Unsupervised machine learning">
        <div className="stat-heading">Unsupervised</div>
        <div className="stat-empty-note">Clustering needs at least two numeric columns to use as features.</div>
      </section>
    );
  }

  return (
    <section className="stat-clusters" aria-label="Unsupervised machine learning">
      <div className="stat-heading">Unsupervised</div>
      <div className="stat-prob-grid">
        <label className="stat-prob-field">
          <span>Method</span>
          <select value={method} onChange={(event) => setMethod(event.target.value as ClusteringMethod)} aria-label="Clustering method">
            {CLUSTER_METHODS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        {(method === 'kmeans' || method === 'hierarchical') && (
          <label className="stat-prob-field">
            <span>Clusters (k)</span>
            <select value={k} onChange={(event) => setK(Number(event.target.value))} aria-label="Number of clusters">
              {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {method === 'hierarchical' && (
          <label className="stat-prob-field">
            <span>Linkage</span>
            <select value={linkage} onChange={(event) => setLinkage(event.target.value as Linkage)} aria-label="Hierarchical linkage">
              {LINKAGES.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </select>
          </label>
        )}
        {method === 'dbscan' && (
          <>
            <label className="stat-prob-field">
              <span>Epsilon</span>
              <input
                type="number"
                min={0.01}
                step={0.05}
                value={eps}
                placeholder="auto"
                onChange={(event) => setEps(event.target.value)}
                aria-label="DBSCAN epsilon"
              />
            </label>
            <label className="stat-prob-field">
              <span>Min points</span>
              <input
                type="number"
                min={1}
                step={1}
                value={minPoints}
                onChange={(event) => setMinPoints(Number(event.target.value))}
                aria-label="DBSCAN minimum points"
              />
            </label>
          </>
        )}
        <label className="stat-prob-field stat-prob-check">
          <span>Standardize</span>
          <input
            type="checkbox"
            checked={standardize}
            onChange={(event) => setStandardize(event.target.checked)}
            aria-label="Standardize clustering features"
          />
        </label>
      </div>

      <div className="cluster-features" role="group" aria-label="Clustering features">
        <span className="stat-test-checks-label">Features · up to {MAX_FEATURES}</span>
        {numeric.map((name) => (
          <label className="stat-test-check-item" key={name}>
            <input
              type="checkbox"
              checked={features.includes(name)}
              onChange={() => toggle(name)}
              aria-label={`Use ${name} as a clustering feature`}
            />
            {name}
          </label>
        ))}
      </div>

      {selected?.error && <div className="stat-empty-note stat-test-error">{selected.error}</div>}

      {model && (
        <>
          <div className="stat-grid stat-regression-fit">
            <div className="stat-cell"><span className="stat-label">Rows used</span><span className="stat-value">{model.n.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Clusters</span><span className="stat-value">{model.k.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Noise</span><span className="stat-value">{model.noise.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Silhouette</span><span className="stat-value">{model.silhouette === null ? '—' : num(model.silhouette, 3)}</span></div>
            <div className="stat-cell"><span className="stat-label">PC1 + PC2</span><span className="stat-value">{model.pca ? `${Math.round(((model.pca.explained[0] ?? 0) + (model.pca.explained[1] ?? 0)) * 100)}%` : '—'}</span></div>
            <div className="stat-cell"><span className="stat-label">Outliers</span><span className="stat-value">{model.outliers.length.toLocaleString()}</span></div>
          </div>
          <div className="stat-fit-note">
            {features.length} features · {standardize ? 'standardized' : 'raw units'} ·{' '}
            {method === 'kmeans' && `k ${k} · seed 42`}
            {method === 'hierarchical' && `${linkage} linkage · k ${k}${model.params.sampled ? ` · ${model.params.sampled}/${model.n} sampled` : ''}`}
            {method === 'dbscan' && `eps ${num(Number(model.params.eps), 3)} · min ${minPoints}`}
            {' · '}inertia {num(model.inertia, 1)}
            {model.noise > 0 && ' · noise excluded from silhouette'}
          </div>

          <figure className="stat-chart stat-clusters-chart">
            <figcaption>PCA projection · coloured by cluster</figcaption>
            <ClusterScatter model={model} />
          </figure>
          <div className="cluster-legend">
            {Array.from({ length: model.k }, (_, cluster) => (
              <span key={cluster}><i style={{ background: colour(cluster) }} />C{cluster + 1} · {model.sizes[cluster] ?? 0}</span>
            ))}
            {model.noise > 0 && <span><i style={{ background: colour(-1) }} />noise · {model.noise}</span>}
          </div>

          <div className="stat-heading">Cluster comparison</div>
          <table className="stat-test-table cluster-compare">
            <thead><tr><th>Method</th><th>Clusters</th><th>Noise</th><th>Silhouette</th></tr></thead>
            <tbody>
              {results.map((entry) => (
                <tr key={entry.method} className={entry.method === method ? 'cluster-selected' : ''}>
                  <th>{CLUSTER_METHODS.find((item) => item.id === entry.method)?.label}{entry.method === bestMethod ? ' ★' : ''}</th>
                  <td>{entry.model ? entry.model.k : '—'}</td>
                  <td>{entry.model ? entry.model.noise : '—'}</td>
                  <td>{entry.model?.silhouette === null || entry.model?.silhouette === undefined ? '—' : num(entry.model.silhouette, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="stat-fit-note">Silhouette: higher is better; noise is excluded and DBSCAN discovers its own cluster count.</div>

          {model.k > 0 ? (
            <>
              <div className="stat-heading">Cluster profiles</div>
              <div className="cluster-table-wrap">
                <table className="stat-test-table cluster-profiles">
                  <thead>
                    <tr>
                      <th>Cluster</th><th>Rows</th>
                      {model.columns.map((name) => <th key={name} title={name}>{name.slice(0, 9)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {model.originalCentroids.map((centroid, cluster) => (
                      <tr key={cluster}>
                        <th><i className="cluster-dot" style={{ background: colour(cluster) }} />C{cluster + 1}</th>
                        <td>{model.sizes[cluster] ?? 0}</td>
                        {centroid.map((value, index) => <td key={index}>{num(value)}</td>)}
                      </tr>
                    ))}
                    <tr className="cluster-overall">
                      <th>All</th><td>{model.n}</td>
                      {model.means.map((value, index) => <td key={index}>{num(value)}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="stat-heading">Patterns</div>
              <div className="cluster-patterns">
                {Array.from({ length: model.k }, (_, cluster) => {
                  const patterns = model.patterns.filter((entry) => entry.cluster === cluster);
                  return (
                    <div className="cluster-pattern-row" key={cluster}>
                      <span><i className="cluster-dot" style={{ background: colour(cluster) }} />C{cluster + 1}</span>
                      <span>
                        {patterns.length
                          ? patterns.map((entry) => `${entry.direction} ${entry.feature} (${signed(entry.z)} sd)`).join(' · ')
                          : 'no distinguishing feature'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="stat-empty-note">No dense clusters at this epsilon. Raise it or lower the minimum points.</div>
          )}

          <div className="stat-heading">Outliers</div>
          {model.outliers.length ? (
            <>
              <ul className="cluster-outliers">
                {model.outliers.slice(0, 6).map((entry) => (
                  <li key={`${entry.index}|${entry.reason}`}>
                    <span>Row {entry.rowId}</span>
                    <strong>{entry.cluster < 0 ? 'noise' : `C${entry.cluster + 1}`}</strong>
                    <span className="muted">
                      {entry.reason === 'noise'
                        ? `not in a dense region · distance ${num(entry.distance)}`
                        : entry.reason === 'singleton'
                          ? `singleton cluster · nearest other ${num(entry.distance)}`
                          : `distance ${num(entry.distance)} · z ${signed(entry.z ?? 0)}`}
                    </span>
                  </li>
                ))}
              </ul>
              {model.outliers.length > 6 && <div className="stat-fit-note">{model.outliers.length - 6} more flagged.</div>}
            </>
          ) : (
            <div className="stat-empty-note">No distance outliers or singleton clusters at this setting.</div>
          )}

          <div className="stat-heading">Similarity</div>
          {model.nearest.length ? (
            <table className="stat-test-table cluster-similarity">
              <thead><tr><th>Closest rows</th><th>Distance</th><th>Clusters</th></tr></thead>
              <tbody>
                {model.nearest.slice(0, 5).map((pair) => (
                  <tr key={`${pair.rowA}|${pair.rowB}`}>
                    <th>#{pair.rowA} ↔ #{pair.rowB}</th>
                    <td>{num(pair.distance, 3)}</td>
                    <td>{pair.clusterA < 0 ? 'noise' : `C${pair.clusterA + 1}`} / {pair.clusterB < 0 ? 'noise' : `C${pair.clusterB + 1}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="stat-empty-note">Not enough complete rows to compare similarity.</div>
          )}
        </>
      )}

      <div className="fp-note">
        Complete rows only. Features are standardized by default so no column dominates by scale; k-means uses seeded
        k-means++ initialization and Lloyd iterations, hierarchical clustering merges with the chosen linkage and samples
        at most 300 rows for large inputs before assigning every row, and DBSCAN labels sparse rows as noise. PCA is the
        eigen-decomposition of the feature covariance, silhouette compares each row with its own and the nearest other
        cluster, and outliers are distance-to-centroid beyond 5 robust deviations, singleton clusters, or DBSCAN noise.
        Everything runs locally; no rows leave the workspace.
      </div>
    </section>
  );
}

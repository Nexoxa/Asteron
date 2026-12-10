import { useMemo, useState } from 'react';
import type { Column, Dataset, ErrorBars, FitKind, ReferenceBand, ReferenceLine, ReferenceMarker, VizSpec, VizType, Agg } from '../lib/types';
import { parseDrillPath } from '../lib/drill';
import { JOIN_LABELS, joinDatasets, type JoinType } from '../lib/join';
import { VIZ_CATALOG } from '../charts/registry';
import { SAMPLES, buildDataset } from '../lib/data';
import { INDUSTRY_SOLUTIONS, solutionNeedsFile } from '../lib/industrySolutions';
import { parseCSV, parseJSONRecords } from '../lib/csv';

/* ------------------------------------------------------------------ */
/* data source                                                         */
/* ------------------------------------------------------------------ */

export function DataSourceDialog({ onLoad, onClose }: { onLoad: (ds: Dataset, sourceUrl?: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'sample' | 'industry' | 'file' | 'paste' | 'url'>('sample');
  const [paste, setPaste] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const loadText = (text: string, name: string, sourceUrl?: string) => {
    try {
      const trimmed = text.trim();
      const ds = trimmed.startsWith('[') || trimmed.startsWith('{') ? parseJSONRecords(trimmed, name) : parseCSV(text, name);
      onLoad(ds, sourceUrl);
    } catch (e: any) {
      setError(e?.message ?? 'Could not parse the data.');
    }
  };

  const fetchUrl = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url.trim());
      if (!res.ok) throw new Error(`The endpoint returned HTTP ${res.status}.`);
      const text = await res.text();
      let label = url.trim();
      try {
        label = new URL(url.trim()).hostname;
      } catch {
        /* keep raw url */
      }
      loadText(text, label, url.trim());
    } catch (e: any) {
      setError(`${e?.message ?? 'Request failed'}. If the endpoint is on another origin, it must send CORS headers or be proxied.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <span>Data source</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="dialog-tabs">
          {(['sample', 'industry', 'file', 'paste', 'url'] as const).map((t) => (
            <button key={t} className={`dtab ${tab === t ? 'active' : ''}`} onClick={() => { setTab(t); setError(''); setNotice(''); }}>
              {t === 'sample' ? 'Sample analyses' : t === 'industry' ? 'Industry solutions' : t === 'file' ? 'CSV / JSON file' : t === 'paste' ? 'Paste data' : 'Endpoint URL'}
            </button>
          ))}
        </div>
        <div className="modal-body">
          {tab === 'sample' && (
            <div className="sample-grid">
              {SAMPLES.map((s) => (
                <button key={s.key} className="sample-card" onClick={() => onLoad(buildDataset(s.key))}>
                  <span className="sample-name">{s.name}</span>
                  <span className="sample-desc">{s.description}</span>
                  <span className="sample-open">Open analysis →</span>
                </button>
              ))}
            </div>
          )}

          {tab === 'industry' && (
            <>
              <p className="mutedsmall">
                Start from a synthetic sample, or load a de-identified local file. No industry model, credential or
                customer data is bundled.
              </p>
              <div className="sample-grid">
                {INDUSTRY_SOLUTIONS.map((solution) => {
                  const sampleName = solution.sample ? SAMPLES.find((sample) => sample.key === solution.sample)?.name : null;
                  return (
                    <button
                      key={solution.id}
                      className="sample-card solution-card"
                      onClick={() => {
                        if (solution.sample) {
                          onLoad(buildDataset(solution.sample));
                          return;
                        }
                        setNotice(solution.prerequisite ?? '');
                        setTab('file');
                        setError('');
                      }}
                    >
                      <span className="solution-industry">{solution.industry}</span>
                      <span className="sample-name">{solution.title}</span>
                      <span className="sample-desc">{solution.description}</span>
                      <span className="solution-focus">{solution.focus.join(' · ')}</span>
                      <span className="sample-open">
                        {solutionNeedsFile(solution) ? 'Choose a local file →' : `Open ${sampleName} →`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'file' && (
            <div className="drop">
              {notice && <div className="dialog-note">{notice}</div>}
              <p>Choose a <strong>.csv</strong>, <strong>.tsv</strong> or <strong>.json</strong> file. The first row is used as column headers; types are inferred.</p>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.json,text/csv,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setError('');
                  const reader = new FileReader();
                  reader.onload = () => loadText(String(reader.result ?? ''), file.name.replace(/\.[^.]+$/, ''));
                  reader.onerror = () => setError('The file could not be read.');
                  reader.readAsText(file);
                }}
              />
              <p className="muted">Files are parsed locally on this device; nothing is uploaded.</p>
            </div>
          )}

          {tab === 'paste' && (
            <div className="paste">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} spellCheck={false}
                placeholder={'Region,Month,Sales,Profit\nEast,2026-01,184000,32100\nWest,2026-01,152300,28900'} />
              <button className="tbtn primary" disabled={!paste.trim()} onClick={() => loadText(paste, 'Pasted data')}>Load pasted data</button>
            </div>
          )}

          {tab === 'url' && (
            <div className="url-load">
              <p>Fetch a CSV or a JSON array of objects from an HTTP endpoint. The request is sent directly from this app, so the endpoint must allow CORS.</p>
              <div className="url-row">
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com/v1/orders.csv"
                  onKeyDown={(e) => e.key === 'Enter' && fetchUrl()} />
                <button className="tbtn primary" onClick={fetchUrl} disabled={busy || !url.trim()}>{busy ? 'Fetching…' : 'Fetch'}</button>
              </div>
              <pre className="muted small">{`GET ${url || 'https://…'}
Accept: text/csv, application/json`}</pre>
            </div>
          )}

          {error && <div className="dialog-error">{error}</div>}
        </div>
        <div className="modal-foot">
          <span className="muted">Local data engine · no server round trip</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* join reference table                                                */
/* ------------------------------------------------------------------ */

export function JoinDialog({ dataset, onJoin, onClose }: { dataset: Dataset; onJoin: (ds: Dataset) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [right, setRight] = useState<Dataset | null>(null);
  const [error, setError] = useState('');
  const [type, setType] = useState<JoinType>('left');
  const [leftKey, setLeftKey] = useState(() => dataset.columns.find((c) => /region|key|id|code|categor|name/i.test(c.name))?.name ?? dataset.columns[0]?.name ?? '');
  const [rightKey, setRightKey] = useState('');

  const useText = (source: string, label: string) => {
    try {
      const trimmed = source.trim();
      const ds = trimmed.startsWith('[') || trimmed.startsWith('{') ? parseJSONRecords(trimmed, label) : parseCSV(source, label);
      setRight(ds);
      setError('');
      const common = ds.columns.find((column) => dataset.columns.some((left) => left.name === column.name));
      setRightKey(common?.name ?? ds.columns[0]?.name ?? '');
      if (common) setLeftKey(common.name);
    } catch (e: any) {
      setRight(null);
      setError(e?.message ?? 'Could not parse the reference table.');
    }
  };

  const result = useMemo(() => {
    if (!right || !leftKey || !rightKey) return null;
    try {
      return joinDatasets(dataset, right, { type, leftKey, rightKey });
    } catch (e: any) {
      return { error: e?.message ?? 'The tables could not be joined.' } as const;
    }
  }, [dataset, right, type, leftKey, rightKey]);

  const failed = result && 'error' in result ? result.error : '';
  const joined = result && !('error' in result) ? result : null;
  const shownColumns = joined ? joined.columns.slice(0, 9) : [];
  const unmatchedSides = new Map<number, 'left' | 'right'>(
    joined ? joined.unmatchedSamples.map((entry) => [entry.row.__id, entry.side] as const) : []
  );
  // Show the head of the result plus the rows that only exist on one side, so a
  // right or full join is inspectable even when the unmatched rows sort last.
  const previewRows = joined
    ? Array.from(
        new Map(
          [...joined.rows.slice(0, 5), ...joined.unmatchedSamples.map((entry) => entry.row)].map(
            (row) => [row.__id, row] as const
          )
        ).values()
      )
    : [];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide">
        <div className="modal-head">
          <span>Join tables</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <p className="muted">
            Load a reference table and match it to <strong>{dataset.name}</strong> on a shared key. Keys are compared
            after trimming and case folding, so “East”, “ east ” and “EAST” match.
          </p>
          <div className="join-source">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              placeholder={'Region,Manager,Target\nEast,Alice Chen,420000\nWest,Bob Ortiz,460000'}
            />
            <div className="join-source-actions">
              <button className="tbtn primary" disabled={!text.trim()} onClick={() => useText(text, 'Reference table')}>Use pasted CSV</button>
              <label className="tbtn file-btn">
                Upload CSV / JSON
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.json,text/csv,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => useText(String(reader.result ?? ''), file.name.replace(/\.[^.]+$/, ''));
                    reader.onerror = () => setError('The file could not be read.');
                    reader.readAsText(file);
                  }}
                />
              </label>
            </div>
          </div>

          {right && (
            <div className="field-grid">
              <label className="field">
                <span>Join type</span>
                <select value={type} onChange={(e) => setType(e.target.value as JoinType)}>
                  {(Object.keys(JOIN_LABELS) as JoinType[]).map((key) => <option key={key} value={key}>{JOIN_LABELS[key]}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{dataset.name} key</span>
                <select value={leftKey} onChange={(e) => setLeftKey(e.target.value)}>
                  {dataset.columns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{right.name} key</span>
                <select value={rightKey} onChange={(e) => setRightKey(e.target.value)}>
                  {right.columns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
            </div>
          )}

          {error && <div className="dialog-error">{error}</div>}
          {failed && <div className="dialog-error">{failed}</div>}

          {joined && (
            <div className="join-preview">
              <div className="join-stats">
                <span><strong>{joined.stats.leftRows.toLocaleString()}</strong> left</span>
                <span><strong>{joined.stats.rightRows.toLocaleString()}</strong> right</span>
                <span><strong>{joined.stats.matchedPairs.toLocaleString()}</strong> result rows</span>
                <span><strong>{joined.stats.matchedLeft.toLocaleString()}</strong> matched</span>
                <span><strong>{joined.stats.unmatchedLeft.toLocaleString()}</strong> unmatched left</span>
                <span><strong>{joined.stats.unmatchedRight.toLocaleString()}</strong> unmatched right</span>
              </div>
              {joined.warnings.map((warning) => <div className="join-warn" key={warning}>{warning}</div>)}
              <div className="join-table-wrap">
                <table className="mini-table">
                  <thead>
                    <tr><th>Sample</th>{shownColumns.map((column) => <th key={column.name}>{column.name}</th>)}{joined.columns.length > shownColumns.length && <th>…</th>}</tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => {
                      const side = unmatchedSides.get(row.__id);
                      return (
                        <tr key={row.__id}>
                          <td>{side && <span className={`join-side ${side}`}>{side === 'left' ? 'left only' : 'right only'}</span>}</td>
                          {shownColumns.map((column) => <td key={column.name}>{row[column.name] === null || row[column.name] === undefined ? <span className="muted">null</span> : String(row[column.name])}</td>)}
                          {joined.columns.length > shownColumns.length && <td className="muted">…</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        <div className="modal-foot">
          <span className="muted">{joined ? `${joined.columns.length} columns · ${joined.rows.length.toLocaleString()} rows` : 'No reference table loaded yet'}</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button className="tbtn primary" disabled={!joined || !joined.rows.length} onClick={() => joined && onJoin(joined.dataset)}>
            Apply join
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* visualization properties                                            */
/* ------------------------------------------------------------------ */

const AGGS: Agg[] = ['sum', 'avg', 'count', 'min', 'max', 'median', 'distinct', 'stdev', 'var'];

const AGG_LABELS: Record<Agg, string> = {
  sum: 'Sum',
  avg: 'Average',
  count: 'Count',
  min: 'Minimum',
  max: 'Maximum',
  median: 'Median',
  distinct: 'Distinct count',
  stdev: 'Standard deviation',
  var: 'Variance',
};

let newVizSeq = 0;

function suggest(type: VizType, columns: Column[], prev: Partial<VizSpec>): Partial<VizSpec> {
  const num = columns.filter((c) => c.type === 'number').map((c) => c.name);
  const dim = columns.filter((c) => c.type !== 'number').map((c) => c.name);
  const date = columns.filter((c) => c.type === 'date').map((c) => c.name);
  const labelCols = columns.filter((c) => c.type === 'string').map((c) => c.name);
  const categorical =
    labelCols.find((c) => /task|activity|project|phase|name|label/i.test(c)) ??
    labelCols.find((c) => /categor|segment|region|group|type|class|channel|product|city|state/i.test(c)) ??
    labelCols.find((c) => !/id|date/i.test(c)) ??
    labelCols[0] ??
    dim[0];
  const lat = num.find((n) => /lat/i.test(n));
  const lon = num.find((n) => /lon|long/i.test(n));
  const base = { ...prev, type };
  switch (type) {
    case 'gantt': {
      const colorBy = labelCols.find((c) => c !== categorical && !/id/i.test(c)) ?? dim.find((c) => c !== categorical && c !== date[0] && c !== date[1]);
      return { ...base, x: categorical, start: date[0], end: date[1], colorBy, y: undefined, sizeBy: undefined, agg: 'sum' };
    }
    case 'beeswarm':
      return { ...base, x: categorical, y: num[0], colorBy: dim[1], sizeBy: undefined, agg: 'sum' };
    case 'map':
      return { ...base, x: lat ?? num[0], y: lon ?? num[1], colorBy: dim[0], sizeBy: num[0], agg: 'sum' };
    case 'kpi':
    case 'gauge':
      return { ...base, x: undefined, colorBy: undefined, sizeBy: undefined, y: num[0], agg: type === 'kpi' ? 'sum' : 'avg' };
    case 'parallel':
      return { ...base, x: undefined, y: undefined, sizeBy: undefined, colorBy: dim[0] };
    case 'scatter':
    case 'bubble':
      return { ...base, x: num[1] ?? num[0], y: num[0], colorBy: dim[0], sizeBy: type === 'bubble' ? num[2] ?? num[0] : undefined, agg: 'sum' };
    case 'line':
    case 'area':
      return { ...base, x: date[0] ?? dim[0] ?? num[0], y: num[0], colorBy: date[0] || !dim[0] ? undefined : dim[0], agg: 'sum' };
    case 'heatmap':
      return { ...base, x: dim[0], y: num[0], colorBy: dim[1], sizeBy: undefined, agg: 'avg' };
    case 'treemap':
      return { ...base, x: dim[0] ?? num[0], y: num[0], colorBy: dim[1], agg: 'sum' };
    case 'combo':
      return { ...base, x: dim[0] ?? num[0], y: num[0], sizeBy: num[1], colorBy: undefined, agg: 'sum' };
    case 'scatter3d':
      return { ...base, x: num[1] ?? num[0], y: num[0], sizeBy: num[2] ?? num[0], colorBy: dim[0], agg: 'sum' };
    case 'network':
      return { ...base, x: dim[0] ?? num[0], y: dim[1] ?? num[1], sizeBy: undefined, colorBy: undefined, agg: 'sum' };
    case 'bullet':
      return { ...base, x: dim[0] ?? num[0], y: num[0], sizeBy: num[1], colorBy: undefined, agg: 'sum' };
    case 'trellis': {
      const panel = dim.find((c) => /region|segment|channel|sales team|branch|plate/i.test(c)) ?? dim[1] ?? dim[0];
      const x = dim.find((c) => c !== panel && /categor|segment|channel|branch|type|product|state|city/i.test(c)) ?? dim.find((c) => c !== panel && !/id|date/i.test(c)) ?? dim[0];
      return { ...base, x, y: num[0], panelBy: panel, colorBy: undefined, sizeBy: undefined, agg: 'sum' };
    }
    case 'bar3d':
    case 'pie3d':
    case 'graphicaltable':
    case 'summarytable':
      return { ...base, x: dim[0] ?? num[0], y: num[0], colorBy: undefined, sizeBy: undefined, agg: 'sum' };
    case 'table':
      return { ...base, x: undefined, y: undefined, colorBy: undefined, sizeBy: undefined, agg: 'sum' };
    default:
      return { ...base, x: dim[0] ?? num[0], y: num[0], colorBy: dim[1], sizeBy: undefined, agg: 'sum' };
  }
}

export function VizDialog({
  columns,
  initial,
  onSave,
  onClose,
}: {
  columns: Column[];
  initial?: VizSpec;
  onSave: (spec: VizSpec) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<VizSpec>(
    initial ?? ({
      id: `viz-new-${++newVizSeq}`,
      type: 'bar',
      title: 'Bar / column',
      width: 6,
      height: 300,
      agg: 'sum',
      ...suggest('bar', columns, {}),
    } as VizSpec)
  );
  const [drillText, setDrillText] = useState(() => (initial?.drillPath ?? []).join(' > '));

  const catalog = VIZ_CATALOG.find((c) => c.type === draft.type);
  const numCols = columns.filter((c) => c.type === 'number').map((c) => c.name);
  const dateCols = columns.filter((c) => c.type === 'date').map((c) => c.name);
  const allCols = columns.map((c) => c.name);
  const colType = (n?: string) => columns.find((c) => c.name === n)?.type;
  const regionCols = columns.filter((c) => /^(state|province|country|county|state name|country name)$/i.test(c.name));
  const needsX = !['parallel', 'kpi', 'gauge', 'table'].includes(draft.type);
  const needsY = !['parallel', 'table', 'gantt'].includes(draft.type);
  const drillPath = parseDrillPath(drillText, columns.map((column) => column.name));
  const xNumericRequired = ['scatter', 'scatter3d', 'bubble', 'map'].includes(draft.type);

  const errors = useMemo(() => {
    const out: string[] = [];
    if (needsX && !draft.x) out.push('Choose an X column.');
    if (needsY && !draft.y && draft.agg !== 'count') out.push('Choose a measure for Y, or set the aggregation to count.');
    if (xNumericRequired && draft.x && colType(draft.x) !== 'number') out.push('X must be a numeric column for this chart type.');
    if (needsY && draft.y && colType(draft.y) !== 'number' && draft.agg !== 'count' && draft.type !== 'network') out.push('Y must be a numeric column.');
    if (draft.type === 'map' && (!draft.x || !draft.y)) out.push('Map needs numeric latitude and longitude columns.');
    if (draft.type === 'map' && draft.mapMode === 'choropleth' && !draft.colorBy) out.push('Choropleth needs a region column (Color by), such as State.');
    if (draft.type === 'combo' && !draft.sizeBy) out.push('Combination charts need a line measure (Size by).');
    if (draft.clickAction === 'drill' && drillPath.length < 2) {
      out.push('Drill down needs at least two known columns in the drill-down order, e.g. Category > Sub-Category.');
    }
    if (draft.type === 'scatter3d' && (!draft.sizeBy || colType(draft.sizeBy) !== 'number')) out.push('3D scatter needs a numeric Z measure.');
    for (const band of draft.refBands ?? []) {
      if (!Number.isFinite(band.from) || !Number.isFinite(band.to)) out.push('Reference bands need numeric start and end values.');
    }
    for (const marker of draft.refMarkers ?? []) {
      if (!Number.isFinite(marker.x) || !Number.isFinite(marker.y)) out.push('Reference markers need numeric X and Y values.');
    }
    if (draft.type === 'gantt') {
      if (!draft.start) out.push('Choose a start date column.');
      else if (colType(draft.start) !== 'date') out.push('Start must be a date column.');
      if (!draft.end) out.push('Choose an end date column.');
      else if (colType(draft.end) !== 'date') out.push('End must be a date column.');
      if (
        draft.start &&
        draft.end &&
        colType(draft.start) === 'date' &&
        colType(draft.end) === 'date' &&
        Date.parse(draft.end) < Date.parse(draft.start)
      ) {
        out.push('End date must be on or after the start date.');
      }
    }
    return out;
    // drillPath is derived from drillText and columns; both must be dependencies or
    // typing a drill order leaves a stale "needs two columns" error and blocks Save.
  }, [draft, drillText, columns, needsX, needsY, xNumericRequired]);

  const set = (patch: Partial<VizSpec>) => setDraft((d) => ({ ...d, ...patch }));
  const supportsReference = ['scatter', 'bubble', 'line', 'area'].includes(draft.type);
  const refAxes: ('x' | 'y')[] = ['scatter', 'bubble'].includes(draft.type) ? ['x', 'y'] : ['y'];
  const refId = (prefix: string) => `ref-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const setRef = (id: string, patch: Partial<ReferenceLine>) =>
    set({ refLines: (draft.refLines ?? []).map((line) => (line.id === id ? { ...line, ...patch } : line)) });
  const addRef = () =>
    set({
      refLines: [
        ...(draft.refLines ?? []),
        { id: refId('line'), axis: refAxes[0], value: 0, label: '', color: '#b03a2e' },
      ],
    });
  const setBand = (id: string, patch: Partial<ReferenceBand>) =>
    set({ refBands: (draft.refBands ?? []).map((band) => (band.id === id ? { ...band, ...patch } : band)) });
  const addBand = () =>
    set({
      refBands: [
        ...(draft.refBands ?? []),
        { id: refId('band'), axis: refAxes[0], from: 0, to: 1, label: '', color: '#b03a2e' },
      ],
    });
  const setMarker = (id: string, patch: Partial<ReferenceMarker>) =>
    set({ refMarkers: (draft.refMarkers ?? []).map((marker) => (marker.id === id ? { ...marker, ...patch } : marker)) });
  const addMarker = () =>
    set({
      refMarkers: [...(draft.refMarkers ?? []), { id: refId('marker'), x: 0, y: 0, label: '', color: '#8e44ad' }],
    });

  const pickType = (type: VizType) => {
    const meta = VIZ_CATALOG.find((c) => c.type === type)!;
    const allowX = ['scatter', 'bubble'].includes(type);
    setDraft((d) => ({
      ...d,
      ...suggest(type, columns, {}),
      title: meta.label,
      refLines: (d.refLines ?? []).filter((line) => line.axis === 'y' || allowX),
      refBands: (d.refBands ?? []).filter((band) => band.axis === 'y' || allowX),
      refMarkers: allowX ? d.refMarkers : undefined,
    }));
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <span>{initial ? 'Visualization properties' : 'Add visualization'}</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="type-grid">
            {VIZ_CATALOG.map((c) => (
              <button key={c.type} className={`type-btn ${draft.type === c.type ? 'active' : ''}`} onClick={() => pickType(c.type)}>
                <span className="type-name">{c.label}</span>
                <span className="type-group">{c.group}</span>
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field">
              <span>Title</span>
              <input value={draft.title} onChange={(e) => set({ title: e.target.value })} />
            </label>
            {draft.type !== 'gantt' && (
              <label className="field">
                <span>Aggregation</span>
                <select value={draft.agg} onChange={(e) => set({ agg: e.target.value as Agg })}>
                  {AGGS.map((a) => <option key={a} value={a}>{AGG_LABELS[a]}</option>)}
                </select>
              </label>
            )}

            {needsX && (
              <label className="field">
                <span>X axis{draft.type === 'map' ? ' (latitude)' : ''}</span>
                <select value={draft.x ?? ''} onChange={(e) => set({ x: e.target.value || undefined })}>
                  <option value="">— none —</option>
                  {(xNumericRequired ? numCols : allCols).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}

            {draft.type === 'gantt' && (
              <>
                <label className="field">
                  <span>Start date</span>
                  <select value={draft.start ?? ''} onChange={(e) => set({ start: e.target.value || undefined })}>
                    <option value="">— none —</option>
                    {dateCols.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>End date</span>
                  <select value={draft.end ?? ''} onChange={(e) => set({ end: e.target.value || undefined })}>
                    <option value="">— none —</option>
                    {dateCols.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
              </>
            )}

            {needsY && (
              <label className="field">
                <span>{draft.type === 'map' ? 'Y axis (longitude)' : draft.type === 'network' ? 'Y axis (target node)' : 'Y axis / measure'}</span>
                <select value={draft.y ?? ''} onChange={(e) => set({ y: e.target.value || undefined })}>
                  <option value="">Count of rows</option>
                  {(draft.type === 'network' ? allCols : numCols).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}

            {catalog?.roles.includes('colorBy') && (
              <label className="field">
                <span>{draft.type === 'map' && draft.mapMode === 'choropleth' ? 'Region column' : 'Color by'}</span>
                <select value={draft.colorBy ?? ''} onChange={(e) => set({ colorBy: e.target.value || undefined })}>
                  <option value="">— single color —</option>
                  {allCols.filter((c) => c !== draft.x && c !== draft.y && c !== draft.start && c !== draft.end).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}

            {draft.type === 'trellis' && (
              <label className="field">
                <span>Panel by</span>
                <select value={draft.panelBy ?? ''} onChange={(e) => set({ panelBy: e.target.value || undefined })}>
                  <option value="">— single panel —</option>
                  {allCols.filter((c) => c !== draft.x && c !== draft.y && c !== draft.colorBy).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}

            {needsX && (
              <>
                <label className="field">
                  <span>Drill-down order</span>
                  <input
                    value={drillText}
                    onChange={(e) => setDrillText(e.target.value)}
                    placeholder="Category > Sub-Category > Product"
                  />
                </label>
                <label className="field">
                  <span>On click</span>
                  <select
                    value={draft.clickAction ?? 'mark'}
                    onChange={(e) => set({ clickAction: e.target.value as VizSpec['clickAction'] })}
                  >
                    <option value="mark">Mark rows</option>
                    <option value="drill">Drill down</option>
                    <option value="drillthrough">Drill through to details</option>
                  </select>
                </label>
              </>
            )}

            {catalog?.roles.includes('sizeBy') && (
              <label className="field">
                <span>
                  {draft.type === 'scatter3d' ? 'Z axis (size by)' : draft.type === 'combo' ? 'Line measure (size by)' : draft.type === 'bullet' ? 'Target measure (size by)' : draft.type === 'map' ? (draft.mapMode === 'choropleth' ? 'Measure (shade by)' : 'Bubble size (size by)') : draft.type === 'network' ? 'Link weight (size by)' : 'Size by'}
                </span>
                <select value={draft.sizeBy ?? ''} onChange={(e) => set({ sizeBy: e.target.value || undefined })}>
                  <option value="">— none —</option>
                  {numCols.filter((c) => c !== draft.y).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}

            <label className="field">
              <span>Width (grid columns)</span>
              <select value={draft.width ?? 6} onChange={(e) => set({ width: Number(e.target.value) })}>
                {[3, 4, 5, 6, 7, 8, 9, 12].map((w) => <option key={w} value={w}>{w} / 12</option>)}
              </select>
            </label>
            <label className="field">
              <span>Height (px)</span>
              <input type="number" min={140} max={900} step={20} value={draft.height ?? 300} onChange={(e) => set({ height: Number(e.target.value) })} />
            </label>
          </div>

          <div className="options-row">
            {draft.type === 'bar' && (
              <>
                <label><input type="checkbox" checked={!!draft.stacked} onChange={(e) => set({ stacked: e.target.checked })} /> Stacked</label>
                <label><input type="checkbox" checked={!!draft.horizontal} onChange={(e) => set({ horizontal: e.target.checked })} /> Horizontal</label>
                {colType(draft.x ?? '') === 'number' && (
                  <label><input type="checkbox" checked={!!draft.bins} onChange={(e) => set({ bins: e.target.checked ? 12 : undefined })} /> Bin numeric X</label>
                )}
                <label><input type="checkbox" checked={!!draft.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} /> Value labels</label>
                <label>
                  Error bars
                  <select value={draft.errorBars ?? ''} onChange={(e) => set({ errorBars: (e.target.value || undefined) as ErrorBars | undefined })} disabled={!!draft.stacked || draft.agg !== 'avg'} title="Spread of the rows behind each bar; needs average aggregation">
                    <option value="">None</option>
                    <option value="se">Standard error</option>
                    <option value="sd">Standard deviation</option>
                    <option value="ci">95% confidence</option>
                  </select>
                </label>
              </>
            )}
            {draft.type === 'map' && (
              <>
                <label className="field">
                  <span>Map layer</span>
                  <select
                    value={draft.mapMode ?? 'markers'}
                    onChange={(e) => {
                      const mapMode = e.target.value as VizSpec['mapMode'];
                      const patch: Partial<VizSpec> = { mapMode };
                      if (mapMode === 'choropleth' && !regionCols.some((c) => c.name === draft.colorBy)) {
                        patch.colorBy = regionCols[0]?.name;
                      }
                      set(patch);
                    }}
                  >
                    <option value="markers">Markers</option>
                    <option value="heat">Heat / density</option>
                    <option value="choropleth">Choropleth (shade regions)</option>
                  </select>
                </label>
                <span className="muted small">
                  {draft.mapMode === 'choropleth'
                    ? 'Shades each basemap region by the measure, joined on the region column (State matches USPS codes and names).'
                    : 'Numeric color columns render a continuous scale.'}
                </span>
              </>
            )}
            {['scatter', 'bubble', 'line', 'area'].includes(draft.type) && colType(draft.colorBy ?? '') === 'number' && (
              <span className="muted small">Numeric color column: continuous scale.</span>
            )}
            {['scatter', 'bubble'].includes(draft.type) && (
              <>
                <label><input type="checkbox" checked={!!draft.logX} onChange={(e) => set({ logX: e.target.checked })} /> Log X</label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!draft.logY}
                    onChange={(e) => set(e.target.checked && draft.fit === 'exponential' ? { logY: true, fit: 'linear' } : { logY: e.target.checked })}
                  />{' '}
                  Log Y
                </label>
                <label><input type="checkbox" checked={!!draft.trend} onChange={(e) => set({ trend: e.target.checked })} /> Fit line</label>
                {draft.trend && (
                  <label>
                    Fit
                    <select value={draft.fit ?? 'linear'} onChange={(e) => set({ fit: e.target.value as FitKind })} title={draft.logY ? 'Exponential is defined on raw values, so a log Y axis offers linear and quadratic fits' : undefined}>
                      <option value="linear">Linear</option>
                      <option value="quadratic">Quadratic</option>
                      {!draft.logY && <option value="exponential">Exponential</option>}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>

          {supportsReference && (
            <div className="ref-editor">
              <div className="ref-head">
                <span>Reference lines</span>
                <button type="button" className="tbtn" onClick={addRef}>＋ Add line</button>
              </div>
              {!draft.refLines?.length && <div className="ref-empty">Thresholds render across the numeric axes.</div>}
              {draft.refLines?.map((line) => (
                <div className="ref-row" key={line.id}>
                  <select value={line.axis} onChange={(e) => setRef(line.id, { axis: e.target.value as 'x' | 'y' })} disabled={refAxes.length === 1}>
                    {refAxes.map((axis) => <option key={axis} value={axis}>{axis === 'x' ? `X · ${draft.x ?? 'axis'}` : `Y · ${draft.y ?? 'measure'}`}</option>)}
                  </select>
                  <input type="number" step="any" value={line.value} onChange={(e) => setRef(line.id, { value: Number(e.target.value) })} aria-label="Line value" />
                  <input className="ref-label" value={line.label ?? ''} placeholder="Label (optional)" onChange={(e) => setRef(line.id, { label: e.target.value })} aria-label="Line label" />
                  <input type="color" value={line.color ?? '#b03a2e'} onChange={(e) => setRef(line.id, { color: e.target.value })} title="Line color" />
                  <button type="button" className="icon-btn" onClick={() => set({ refLines: (draft.refLines ?? []).filter((row) => row.id !== line.id) })} title="Remove reference line">✕</button>
                </div>
              ))}

              <div className="ref-head">
                <span>Reference bands</span>
                <button type="button" className="tbtn" onClick={addBand}>＋ Add band</button>
              </div>
              {!draft.refBands?.length && <div className="ref-empty">Shade a value range; reversed ends are accepted.</div>}
              {draft.refBands?.map((band) => (
                <div className="ref-row ref-band-row" key={band.id}>
                  <select value={band.axis} onChange={(e) => setBand(band.id, { axis: e.target.value as 'x' | 'y' })} disabled={refAxes.length === 1} aria-label="Band axis">
                    {refAxes.map((axis) => <option key={axis} value={axis}>{axis === 'x' ? `X · ${draft.x ?? 'axis'}` : `Y · ${draft.y ?? 'measure'}`}</option>)}
                  </select>
                  <input type="number" step="any" value={band.from} onChange={(e) => setBand(band.id, { from: Number(e.target.value) })} aria-label="Band start" title="Band start" />
                  <input type="number" step="any" value={band.to} onChange={(e) => setBand(band.id, { to: Number(e.target.value) })} aria-label="Band end" title="Band end" />
                  <input className="ref-label" value={band.label ?? ''} placeholder="Label (optional)" onChange={(e) => setBand(band.id, { label: e.target.value })} aria-label="Band label" />
                  <input type="color" value={band.color ?? '#b03a2e'} onChange={(e) => setBand(band.id, { color: e.target.value })} title="Band color" />
                  <button type="button" className="icon-btn" onClick={() => set({ refBands: (draft.refBands ?? []).filter((row) => row.id !== band.id) })} title="Remove reference band">✕</button>
                </div>
              ))}

              {['scatter', 'bubble'].includes(draft.type) && (
                <>
                  <div className="ref-head">
                    <span>Reference markers</span>
                    <button type="button" className="tbtn" onClick={addMarker}>＋ Add marker</button>
                  </div>
                  {!draft.refMarkers?.length && <div className="ref-empty">Pin a labelled point at an X and Y value.</div>}
                  {draft.refMarkers?.map((marker) => (
                    <div className="ref-row ref-marker-row" key={marker.id}>
                      <input type="number" step="any" value={marker.x} onChange={(e) => setMarker(marker.id, { x: Number(e.target.value) })} aria-label="Marker X" title="Marker X" />
                      <input type="number" step="any" value={marker.y} onChange={(e) => setMarker(marker.id, { y: Number(e.target.value) })} aria-label="Marker Y" title="Marker Y" />
                      <input className="ref-label" value={marker.label ?? ''} placeholder="Label (optional)" onChange={(e) => setMarker(marker.id, { label: e.target.value })} aria-label="Marker label" />
                      <input type="color" value={marker.color ?? '#8e44ad'} onChange={(e) => setMarker(marker.id, { color: e.target.value })} title="Marker color" />
                      <button type="button" className="icon-btn" onClick={() => set({ refMarkers: (draft.refMarkers ?? []).filter((row) => row.id !== marker.id) })} title="Remove reference marker">✕</button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {!!errors.length && <div className="dialog-warn">{errors.map((e) => <div key={e}>{e}</div>)}</div>}
        </div>
        <div className="modal-foot">
          <span className="muted">{draft.type === 'parallel' ? 'Uses every numeric column (up to 7).' : 'Columns update live as filters change.'}</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button className="tbtn primary" disabled={!!errors.length} onClick={() => onSave({ ...draft, drillPath: drillPath.length ? drillPath : undefined, title: draft.title.trim() || catalog?.label || 'Visualization' })}>
            {initial ? 'Apply' : 'Add visualization'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* about                                                               */
/* ------------------------------------------------------------------ */

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal about">
        <div className="modal-head">
          <span>About this build</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <h3>Asteron 2.27.0</h3>
          <p>Asteron is an open-source, local-first visual analytics workspace: pages with authored text, a global filter panel, cross-visual marking, drill-down hierarchies with breadcrumbs, drill-through into the details table, a raw data table, missing-data and date-cadence profiling, calculated columns, keyed joins with reference tables, process control charts (I-MR, X-bar/R and attribute p/c/u) with phase limits and capability indices, what-if scenario comparison, threshold alerts with an in-app notification when a rule starts to trigger, bookmarks, document undo/redo, Find, editing and viewing modes, twenty-nine chart types driven by a shared in-memory aggregation engine, and keyboard-operable marks that mirror click-to-mark in every visualization. Cleaning steps remove duplicate rows, handle missing values, refuse invalid records, correct types, standardize text, replace values, remove columns and rows, harmonize categories, transform date fields and flag outliers, with a live preview and each step recorded in the lineage panel. Transformations rename, split, combine and calculate columns, apply math, string and date steps, group and aggregate, sort, pivot, unpivot and append from a reference table, with the same preview and lineage. Dashboard pages can also carry images, hyperlinks and action buttons that open a page, step between pages, open a side panel, clear the marking, reset the filters or set a document parameter, and authored text can reference those parameters as {'{{name}}'}.</p>
          <p>Data can be loaded from CSV/TSV/JSON files, pasted text, HTTP endpoints, or one of the five bundled synthetic datasets, including the Production Line manufacturing sample with yield, quality and equipment pages. Everything runs locally on this device, and an analysis (data, pages, filters, styled map layers) can be saved to and reopened from a portable <code>.asteron</code> document. Earlier <code>.dxp</code> documents open through File → Open for migration; saving always writes an <code>.asteron</code> file. Only <code>.asteron</code> is registered for double-click, so ordinary JSON files are never hijacked.</p>
          <p>Map visuals use bundled US-state and world-country boundaries, simplified from Natural Earth (public domain) and PublicaMundi's US states dataset, and loaded from local <code>/geo</code> assets — no tile server or API key. Maps switch between marker, heat and choropleth data layers over the bundled reference basemap or up to 12 custom GeoJSON/ESRI Shapefile layers, with per-layer visibility, fill, stroke, opacity, role and ordering (polygons become layers, points become a table, WGS84 only), and zoom with the wheel and pan by dragging. Image and WMS layers are documented as external, opt-in service boundaries. The Statistics panel also fits probability distributions, compares the marked and unmarked distributions, and runs hypothesis tests on the current scope: one-sample, independent (Welch or pooled) and paired t-tests, one-way and two-way ANOVA, MANOVA, chi-square goodness-of-fit and independence, Mann-Whitney, Wilcoxon, Kruskal-Wallis, Friedman, Jarque-Bera and Anderson-Darling normality, Levene and variance F-tests, each with its statistic, degrees of freedom, p-value, effect size and assumption notes. The same panel adds sampling analysis: a t-based mean interval at 90/95/99%, the number of rows needed for a target margin of error, and a seeded bootstrap distribution of the mean that can be resampled. It also fits regression models: simple and multiple least squares, polynomial curves, exponential growth and logistic regression, with coefficient tables, standard errors, confidence and prediction intervals, R², F and likelihood-ratio tests, leverage, Cook's distance, residual diagnostics and residual plots. A time-series section buckets a date column by day, week, month, quarter or year and reports trend, additive seasonality, moving averages, autocorrelation, period comparisons, anomaly detection and local forecasts compared by a held-out backtest. A supervised section trains linear or logistic regression, decision trees, random forests, gradient boosting, support vector machines and neural networks on one seeded holdout, compares their metrics and confusion matrices, ranks and standardizes features, records parameters and importances, and predicts a new row. A predictive-modelling section adds guided demand, equipment-failure, quality, performance, customer, defect and future-measurement use cases, chronological future holdouts, actual-versus-predicted and residual charts, probability calibration, segment error analysis and future-row scoring. A model-development section adds categorical multiclass outcomes, calendar-derived features, holdout and k-fold cross-validation, confusion matrices and per-class metrics, regression error metrics, feature importance, future-row scoring and portable model recipes. An external-analysis section connects to an operator-supplied Python, R or enterprise R service with explicit metadata, sample or all-row scopes, server-side scripts and ML, reusable snippets and returned result tables; no runtime is bundled and nothing is sent until Run is pressed. A model registry adds metadata, versions, approval, monitoring runs and rules for local recipes and service model references, without storing rows or credentials. Recording a run immediately becomes the latest metrics every rule evaluates, and retired versions cannot be approved again. An unsupervised section clusters rows with k-means, hierarchical clustering or DBSCAN, projects them on principal components, compares methods by silhouette, profiles patterns, flags outliers and lists nearest neighbours.</p>
        </div>
        <div className="modal-foot">
          <button className="tbtn primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

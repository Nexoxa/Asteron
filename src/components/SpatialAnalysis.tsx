import { useEffect, useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import type { MapLayer } from '../lib/geo';
import IndustrialSpatial from './IndustrialSpatial';
import {
  compareSpatialGroups,
  distanceBands,
  extractSpatialPoints,
  filterByRadius,
  findCoordinateColumns,
  gridCells,
  hotspotClusters,
  layerPointSummary,
  moransI,
  nearestPoints,
  quadrantPattern,
  spatialSummary,
  type SpatialCoordinate,
  type SpatialPoint,
  type SpatialSummary,
} from '../lib/spatial';

type Props = {
  rows: Row[];
  columns: Column[];
  mapLayers?: MapLayer[];
  onMark?: (ids: number[], additive: boolean) => void;
};

type Drill = { kind: 'cell' | 'hotspot' | 'feature'; label: string; ids: number[] };

const PATTERNS: Record<SpatialSummary['pattern'], string> = {
  clustered: 'Clustered',
  random: 'Random / no clear pattern',
  dispersed: 'Dispersed',
  insufficient: 'Insufficient points',
};

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 1e-4)) return value.toExponential(2);
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function km(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value < 1) return `${(value * 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })} m`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} km`;
}

function area(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value < 1) return `${(value * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })} ha`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} km²`;
}

function coordinateText(center: SpatialCoordinate | null): string {
  return center ? `${center.lat.toFixed(3)}, ${center.lon.toFixed(3)}` : '—';
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'spatial';
}

export default function SpatialAnalysis({ rows, columns, mapLayers = [], onMark }: Props) {
  const guess = useMemo(() => findCoordinateColumns(columns), [columns]);
  const [latColumn, setLatColumn] = useState(guess?.lat ?? '');
  const [lonColumn, setLonColumn] = useState(guess?.lon ?? '');
  const [measure, setMeasure] = useState('');
  const [category, setCategory] = useState('');
  const [centerDraft, setCenterDraft] = useState<{ lat: string; lon: string } | null>(null);
  const [radiusKm, setRadiusKm] = useState('100');
  const [radiusScope, setRadiusScope] = useState<{ lat: number; lon: number; radiusKm: number } | null>(null);
  const [radiusError, setRadiusError] = useState('');
  const [cellKm, setCellKm] = useState('25');
  const [hotspotRadius, setHotspotRadius] = useState('50');
  const [minPoints, setMinPoints] = useState('4');
  const [drill, setDrill] = useState<Drill | null>(null);
  const [showAllCells, setShowAllCells] = useState(false);
  const [showAllLayers, setShowAllLayers] = useState(false);
  const [showAllGroups, setShowAllGroups] = useState(false);

  const coordinateSignature = `${guess?.lat ?? ''}|${guess?.lon ?? ''}`;
  useEffect(() => {
    if (guess) {
      setLatColumn(guess.lat);
      setLonColumn(guess.lon);
    }
  }, [coordinateSignature]);

  useEffect(() => {
    setRadiusScope(null);
    setCenterDraft(null);
    setRadiusError('');
    setDrill(null);
  }, [latColumn, lonColumn]);

  const numericColumns = useMemo(() => columns.filter((column) => column.type === 'number'), [columns]);
  const measureOptions = useMemo(
    () => numericColumns.filter((column) => column.name !== latColumn && column.name !== lonColumn),
    [numericColumns, latColumn, lonColumn]
  );
  useEffect(() => {
    if (measureOptions.some((column) => column.name === measure)) return;
    const preferred =
      measureOptions.find((column) => /sales|revenue|profit|amount|value|total/i.test(column.name)) ??
      measureOptions.find((column) => /quantity|units|score|production|yield/i.test(column.name));
    setMeasure(preferred?.name ?? measureOptions[0]?.name ?? '');
  }, [measureOptions, measure]);

  const categoryCandidates = useMemo(() => {
    const candidates: { name: string; distinct: number; rank: number }[] = [];
    for (const column of columns) {
      if (column.name === '__id') continue;
      const values = new Set<string>();
      for (const row of rows) {
        values.add(String(row[column.name] ?? ''));
        if (values.size > 30) break;
      }
      if (values.size < 2 || values.size > 30) continue;
      const rank = /^(region|state|province|country|market)/i.test(column.name)
        ? 0
        : /^(city|site|facility|store|location)/i.test(column.name)
          ? 1
          : /^(category|segment|layer|group|type|channel)/i.test(column.name)
            ? 2
            : 3;
      candidates.push({ name: column.name, distinct: values.size, rank });
    }
    return candidates.sort((a, b) => a.rank - b.rank || a.distinct - b.distinct || a.name.localeCompare(b.name));
  }, [rows, columns]);
  useEffect(() => {
    if (categoryCandidates.some((candidate) => candidate.name === category)) return;
    setCategory(categoryCandidates[0]?.name ?? '');
  }, [categoryCandidates, category]);

  const points = useMemo(
    () => extractSpatialPoints(rows, latColumn, lonColumn, measure, category),
    [rows, latColumn, lonColumn, measure, category]
  );
  const baseSummary = useMemo(() => spatialSummary(points), [points]);
  const skipped = rows.length - points.length;

  const centerLatText = centerDraft?.lat ?? (baseSummary ? baseSummary.centroid.lat.toFixed(4) : '');
  const centerLonText = centerDraft?.lon ?? (baseSummary ? baseSummary.centroid.lon.toFixed(4) : '');
  const setCenterPart = (part: 'lat' | 'lon', value: string) => {
    setCenterDraft({
      lat: part === 'lat' ? value : centerDraft?.lat ?? centerLatText,
      lon: part === 'lon' ? value : centerDraft?.lon ?? centerLonText,
    });
  };
  const applyRadius = () => {
    const lat = Number(centerLatText);
    const lon = Number(centerLonText);
    const radius = Number(radiusKm);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setRadiusError('Centre latitude must be between -90 and 90.');
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setRadiusError('Centre longitude must be between -180 and 180.');
      return;
    }
    if (!Number.isFinite(radius) || radius <= 0) {
      setRadiusError('Radius must be a positive number of kilometres.');
      return;
    }
    setRadiusError('');
    setRadiusScope({ lat, lon, radiusKm: radius });
    setDrill(null);
  };
  const clearRadius = () => {
    setRadiusScope(null);
    setRadiusError('');
    setDrill(null);
  };

  const locationPoints = useMemo(
    () => (radiusScope ? filterByRadius(points, radiusScope, radiusScope.radiusKm) : points),
    [points, radiusScope]
  );
  const drillSet = useMemo(() => (drill ? new Set(drill.ids) : null), [drill]);
  const analysisPoints = useMemo(
    () => (drillSet ? locationPoints.filter((point) => drillSet.has(point.id)) : locationPoints),
    [locationPoints, drillSet]
  );
  const analysisSummary = useMemo(() => spatialSummary(analysisPoints), [analysisPoints]);
  const analysisCenter = useMemo(
    () => (radiusScope ? { lat: radiusScope.lat, lon: radiusScope.lon } : analysisSummary?.centroid ?? null),
    [radiusScope, analysisSummary]
  );

  const bandEdges = useMemo(() => {
    const span = radiusScope
      ? radiusScope.radiusKm
      : analysisSummary
        ? Math.max(analysisSummary.bounds.widthKm, analysisSummary.bounds.heightKm) / 2
        : 250;
    const base = Math.max(0.1, span);
    return [0.1, 0.25, 0.5, 0.75, 1].map((fraction) => Math.max(0.05, base * fraction));
  }, [radiusScope, analysisSummary]);
  const bands = useMemo(
    () => (analysisCenter ? distanceBands(analysisPoints, analysisCenter, bandEdges) : []),
    [analysisPoints, analysisCenter, bandEdges]
  );
  const cells = useMemo(() => gridCells(locationPoints, Number(cellKm) || 25), [locationPoints, cellKm]);
  const hotspots = useMemo(
    () =>
      hotspotClusters(
        locationPoints,
        Number(hotspotRadius) || 50,
        Number(minPoints) || 4
      ),
    [locationPoints, hotspotRadius, minPoints]
  );
  const groups = useMemo(() => compareSpatialGroups(analysisPoints, category), [analysisPoints, category]);
  const quadrants = useMemo(() => quadrantPattern(analysisPoints), [analysisPoints]);
  const moran = useMemo(() => (measure ? moransI(analysisPoints) : null), [analysisPoints, measure]);
  const layerSummaries = useMemo(() => layerPointSummary(locationPoints, mapLayers), [locationPoints, mapLayers]);
  const layerRows = useMemo(
    () => layerSummaries.flatMap((layer) => layer.features.map((feature) => ({ ...feature, unmatched: layer.unmatched }))),
    [layerSummaries]
  );
  const nearest = useMemo(
    () => (analysisCenter ? nearestPoints(analysisPoints, analysisCenter, drill ? 24 : 8) : []),
    [analysisPoints, analysisCenter, drill]
  );

  const visibleCells = showAllCells ? cells : cells.slice(0, 8);
  const visibleHotspots = hotspots.clusters.slice(0, 6);
  const visibleGroups = showAllGroups ? groups : groups.slice(0, 10);
  const visibleLayerRows = showAllLayers ? layerRows : layerRows.slice(0, 10);
  const coordinateReady = Boolean(latColumn && lonColumn && latColumn !== lonColumn);

  const openDrill = (kind: Drill['kind'], label: string, ids: number[]) => {
    setDrill({ kind, label, ids });
  };

  return (
    <section className="spatial-analysis" aria-label="Spatial analytics">
      <div className="stat-heading">Spatial analytics</div>
      <div className="stat-empty-note">
        Local WGS84 point analysis. Coordinates, measures and map polygons stay in this workspace; distances use
        great-circle kilometres and grids use a local kilometre projection.
      </div>

      <div className="spatial-fields">
        <label className="stat-prob-field">
          <span>Latitude column</span>
          <select value={latColumn} onChange={(event) => setLatColumn(event.target.value)} aria-label="Latitude column">
            <option value="">Choose column…</option>
            {columns.map((column) => (
              <option key={column.name} value={column.name}>{column.name}</option>
            ))}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Longitude column</span>
          <select value={lonColumn} onChange={(event) => setLonColumn(event.target.value)} aria-label="Longitude column">
            <option value="">Choose column…</option>
            {columns.map((column) => (
              <option key={column.name} value={column.name}>{column.name}</option>
            ))}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Measure</span>
          <select value={measure} onChange={(event) => setMeasure(event.target.value)} aria-label="Spatial measure">
            <option value="">Row count</option>
            {measureOptions.map((column) => (
              <option key={column.name} value={column.name}>{column.name}</option>
            ))}
          </select>
        </label>
        <label className="stat-prob-field">
          <span>Layer / group</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Spatial group or layer">
            <option value="">None</option>
            {categoryCandidates.map((candidate) => (
              <option key={candidate.name} value={candidate.name}>{candidate.name}</option>
            ))}
          </select>
        </label>
      </div>

      {!coordinateReady ? (
        <div className="data-empty">
          Choose a latitude and a different longitude column. Row-level coordinates can be numbers or numeric text.
        </div>
      ) : !points.length ? (
        <div className="data-empty">
          {rows.length
            ? 'No rows in the current scope have valid WGS84 coordinates. Latitude must be -90–90 and longitude -180–180.'
            : 'There are no rows in the current statistics scope to analyse.'}
        </div>
      ) : (
        <>
          {skipped > 0 && (
            <div className="stat-empty-note">
              {skipped.toLocaleString()} row{skipped === 1 ? '' : 's'} skipped for missing, non-numeric or out-of-range
              coordinates.
            </div>
          )}

          {baseSummary && (
            <>
              <div className="stat-grid spatial-summary">
                <div className="stat-cell"><span className="stat-label">Points</span><span className="stat-value">{baseSummary.n.toLocaleString()}</span></div>
                <div className="stat-cell"><span className="stat-label">Locations</span><span className="stat-value">{baseSummary.uniqueLocations.toLocaleString()}</span></div>
                <div className="stat-cell"><span className="stat-label">Coincident rows</span><span className="stat-value">{baseSummary.coincident.toLocaleString()}</span></div>
                <div className="stat-cell"><span className="stat-label">Centroid</span><span className="stat-value" title={coordinateText(baseSummary.centroid)}>{coordinateText(baseSummary.centroid)}</span></div>
                <div className="stat-cell"><span className="stat-label">Extent</span><span className="stat-value">{km(baseSummary.bounds.widthKm)} × {km(baseSummary.bounds.heightKm)}</span></div>
                <div className="stat-cell"><span className="stat-label">Bounding area</span><span className="stat-value">{area(baseSummary.bounds.areaKm2)}</span></div>
                <div className="stat-cell"><span className="stat-label">Density</span><span className="stat-value">{baseSummary.densityPer1000Km2 === null ? '—' : `${fmt(baseSummary.densityPer1000Km2, 2)} / 1,000 km²`}</span></div>
                <div className="stat-cell"><span className="stat-label">Mean nearest</span><span className="stat-value">{km(baseSummary.nearest?.meanKm)}</span></div>
                <div className="stat-cell"><span className="stat-label">Nearest-neighbour index</span><span className="stat-value">{fmt(baseSummary.nearestNeighborIndex)}</span></div>
                <div className="stat-cell"><span className="stat-label">Pattern</span><span className="stat-value">{PATTERNS[baseSummary.pattern]}</span></div>
              </div>
              <div className={`spatial-pattern-note ${baseSummary.pattern}`}>
                {baseSummary.pattern === 'insufficient'
                  ? 'At least two valid points are needed for a nearest-neighbour pattern.'
                  : `Clark–Evans readout: observed nearest distance ${km(baseSummary.nearest?.meanKm)} versus ${km(
                      baseSummary.expectedNearestKm
                    )} expected for a random pattern (index ${fmt(baseSummary.nearestNeighborIndex)}).${
                      baseSummary.coincident > 0
                        ? ` ${baseSummary.coincident.toLocaleString()} rows share a coordinate and count once for nearest distances and density.`
                        : ''
                    }`}
              </div>
            </>
          )}

          <div className="spatial-controls">
            <div className="spatial-control-heading">Location scope</div>
            <div className="spatial-fields">
              <label className="stat-prob-field">
                <span>Centre latitude</span>
                <input
                  type="number"
                  step="any"
                  value={centerLatText}
                  onChange={(event) => setCenterPart('lat', event.target.value)}
                  aria-label="Spatial centre latitude"
                />
              </label>
              <label className="stat-prob-field">
                <span>Centre longitude</span>
                <input
                  type="number"
                  step="any"
                  value={centerLonText}
                  onChange={(event) => setCenterPart('lon', event.target.value)}
                  aria-label="Spatial centre longitude"
                />
              </label>
              <label className="stat-prob-field">
                <span>Radius (km)</span>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={radiusKm}
                  onChange={(event) => setRadiusKm(event.target.value)}
                  aria-label="Spatial radius in kilometres"
                />
              </label>
            </div>
            <div className="spatial-actions">
              <button type="button" className="scope-btn spatial-apply" onClick={applyRadius}>Apply radius</button>
              {radiusScope && <button type="button" className="scope-btn" onClick={clearRadius}>Clear radius</button>}
              <span className="spatial-count">
                {radiusScope
                  ? `${locationPoints.length.toLocaleString()} of ${points.length.toLocaleString()} points within ${km(radiusScope.radiusKm)}`
                  : `${points.length.toLocaleString()} points in scope`}
              </span>
            </div>
            {radiusError && <div className="stat-test-error" role="alert">{radiusError}</div>}

            <div className="spatial-control-heading">Grouping &amp; hotspots</div>
            <div className="spatial-fields">
              <label className="stat-prob-field">
                <span>Grid cell (km)</span>
                <input type="number" min="0.01" step="any" value={cellKm} onChange={(event) => setCellKm(event.target.value)} aria-label="Spatial grid cell size in kilometres" />
              </label>
              <label className="stat-prob-field">
                <span>Hotspot radius (km)</span>
                <input type="number" min="0.001" step="any" value={hotspotRadius} onChange={(event) => setHotspotRadius(event.target.value)} aria-label="Hotspot radius in kilometres" />
              </label>
              <label className="stat-prob-field">
                <span>Minimum points</span>
                <input type="number" min="2" step="1" value={minPoints} onChange={(event) => setMinPoints(event.target.value)} aria-label="Hotspot minimum points" />
              </label>
            </div>
          </div>

          <div className="spatial-drill">
            <button type="button" className="link-btn" onClick={() => setDrill(null)} disabled={!drill}>All scoped points</button>
            {radiusScope && <><span aria-hidden="true">›</span><span>Radius</span></>}
            {drill && <><span aria-hidden="true">›</span><strong>{drill.label}</strong></>}
            <span className="spatial-count">{analysisPoints.length.toLocaleString()} points</span>
            {onMark && (
              <button
                type="button"
                className="link-btn"
                onClick={() => onMark(analysisPoints.map((point) => point.id), false)}
                disabled={!analysisPoints.length}
              >
                Mark these points
              </button>
            )}
            {drill && <button type="button" className="link-btn" onClick={() => setDrill(null)}>Clear drill</button>}
          </div>

          {!analysisPoints.length ? (
            <div className="data-empty">
              No points match the current drill. Clear the drill or widen the radius to continue.
            </div>
          ) : (
            <>
              {analysisSummary && (
                <div className={`spatial-scope-summary ${analysisSummary.pattern}`}>
                  <strong>{analysisSummary.n.toLocaleString()} points</strong>
                  <span>centroid {coordinateText(analysisSummary.centroid)}</span>
                  <span>nearest mean {km(analysisSummary.nearest?.meanKm)}</span>
                  <span>{PATTERNS[analysisSummary.pattern]}</span>
                </div>
              )}

              <div className="stat-heading">Distance distribution</div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Point counts by distance from the analysis centre">
                  <thead><tr><th>Band</th><th>Points</th><th>Share</th><th>{measure || 'Measure'}</th></tr></thead>
                  <tbody>
                    {bands.map((band) => (
                      <tr key={band.label}>
                        <td>{band.label}</td>
                        <td>{band.count.toLocaleString()}</td>
                        <td>{(band.share * 100).toFixed(1)}%</td>
                        <td>{band.meanValue === null ? '—' : fmt(band.meanValue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="stat-heading">Grid grouping</div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Points grouped by spatial grid cell">
                  <thead><tr><th>Cell</th><th>Points</th><th>Share</th><th>{measure || 'Measure'}</th><th>Top group</th><th /></tr></thead>
                  <tbody>
                    {visibleCells.map((cell) => (
                      <tr key={cell.id}>
                        <td>{cell.label}</td>
                        <td>{cell.count.toLocaleString()}</td>
                        <td>{((cell.count / locationPoints.length) * 100).toFixed(1)}%</td>
                        <td>{cell.meanValue === null ? '—' : fmt(cell.meanValue)}</td>
                        <td title={cell.topCategory ?? undefined}>{cell.topCategory ?? '—'}</td>
                        <td><button type="button" className="link-btn" onClick={() => openDrill('cell', `Cell ${cell.label}`, cell.pointIds)}>Drill</button></td>
                      </tr>
                    ))}
                    {!cells.length && <tr><td colSpan={6}>No grid cells.</td></tr>}
                  </tbody>
                </table>
              </div>
              {cells.length > 8 && (
                <button type="button" className="link-btn" onClick={() => setShowAllCells((value) => !value)}>
                  {showAllCells ? 'Show top 8 cells' : `Show all ${cells.length} cells`}
                </button>
              )}

              <div className="stat-heading">Geographic hotspots · DBSCAN</div>
              {hotspots.clusters.length ? (
                <div className="spatial-table-wrap">
                  <table className="stat-test-table spatial-table" aria-label="Dense geographic hotspots">
                    <thead><tr><th>Hotspot</th><th>Points</th><th>Radius</th><th>{measure || 'Measure'}</th><th>Largest group</th><th /></tr></thead>
                    <tbody>
                      {visibleHotspots.map((cluster, index) => (
                        <tr key={cluster.id}>
                          <td>Hotspot {index + 1}</td>
                          <td>{cluster.size.toLocaleString()}</td>
                          <td>{km(cluster.radiusKm)}</td>
                          <td>{cluster.meanValue === null ? '—' : fmt(cluster.meanValue)}</td>
                          <td title={cluster.categories.map((entry) => `${entry.label}: ${entry.count}`).join(', ')}>{cluster.categories[0]?.label ?? '—'}</td>
                          <td><button type="button" className="link-btn" onClick={() => openDrill('hotspot', `Hotspot ${index + 1}`, cluster.pointIds)}>Drill</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="stat-empty-note">
                  No dense clusters at {km(hotspots.radiusKm)} with at least {hotspots.minPoints} points. Sparse points
                  are reported as noise ({hotspots.noise.toLocaleString()}).
                </div>
              )}
              {hotspots.clusters.length > 6 && (
                <div className="stat-empty-note">
                  Showing the 6 largest of {hotspots.clusters.length} hotspots; reduce the radius or raise the minimum
                  points to isolate the strongest clusters.
                </div>
              )}

              <div className="stat-heading">Layer comparison</div>
              {groups.length > 1 ? (
                <>
                  <div className="spatial-table-wrap">
                    <table className="stat-test-table spatial-table" aria-label="Spatial comparison by group">
                      <thead><tr><th>Group</th><th>Points</th><th>Centroid</th><th>Nearest</th><th>Spread</th><th>{measure || 'Measure'}</th></tr></thead>
                      <tbody>
                        {visibleGroups.map((group) => (
                          <tr key={group.label}>
                            <td title={group.label}>{group.label}</td>
                            <td>{group.count.toLocaleString()}</td>
                            <td>{coordinateText(group.centroid)}</td>
                            <td>{km(group.meanNearestKm)}</td>
                            <td>{km(group.standardDistanceKm)}</td>
                            <td>{group.meanValue === null ? '—' : fmt(group.meanValue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {groups.length > 10 && (
                    <button type="button" className="link-btn" onClick={() => setShowAllGroups((value) => !value)}>
                      {showAllGroups ? 'Show top 10 groups' : `Show all ${groups.length} groups`}
                    </button>
                  )}
                </>
              ) : (
                <div className="stat-empty-note">
                  Choose a layer/group column with at least two values to compare spatial footprints.
                </div>
              )}

              <div className="stat-heading">Spatial pattern detection</div>
              {quadrants ? (
                <div className="spatial-pattern-card">
                  <div className="spatial-quadrants" aria-label="Point counts by quadrant around the centroid">
                    {quadrants.counts.map((entry) => (
                      <div key={entry.label} className={entry.label === quadrants.dominant ? 'dominant' : ''}>
                        <span>{entry.label}</span><strong>{entry.count.toLocaleString()}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="spatial-pattern-line">
                    Quadrant χ² {fmt(quadrants.chiSquare)} · df {quadrants.df} · p {quadrants.pValue < 0.001 ? '< 0.001' : fmt(quadrants.pValue, 3)} ·{' '}
                    {quadrants.significant ? `imbalanced toward ${quadrants.dominant}` : 'no significant quadrant imbalance'}
                  </div>
                </div>
              ) : (
                <div className="stat-empty-note">At least two points are needed for a quadrant pattern.</div>
              )}
              {measure ? (
                moran ? (
                  <div className="spatial-pattern-line">
                    Moran's I {fmt(moran.i, 3)} (expected {fmt(moran.expected, 3)}, z {fmt(moran.z, 2)}, p {moran.pValue < 0.001 ? '< 0.001' : fmt(moran.pValue, 3)}) ·{' '}
                    <strong>{moran.pattern}</strong> · {moran.k}-nearest weights on {moran.n.toLocaleString()} measured points
                  </div>
                ) : (
                  <div className="stat-empty-note">Moran's I needs at least five measured points with variation.</div>
                )
              ) : (
                <div className="stat-empty-note">Choose a measure to test spatial autocorrelation.</div>
              )}

              <div className="stat-heading">Map layer overlay</div>
              {!mapLayers.length ? (
                <div className="stat-empty-note">
                  Load a GeoJSON or Shapefile feature layer in <strong>File → Map layers…</strong> to count points inside
                  its polygons. Layer geometry is evaluated locally.
                </div>
              ) : !layerSummaries.length ? (
                <div className="stat-empty-note">
                  No visible feature layers. Show a feature layer in Map layers to compare points against its polygons.
                </div>
              ) : (
                <>
                  {layerRows.length ? (
                    <div className="spatial-table-wrap">
                      <table className="stat-test-table spatial-table" aria-label="Point counts inside visible map layers">
                        <thead><tr><th>Layer / feature</th><th>Points</th><th>Layer share</th><th>{measure || 'Measure'}</th><th /></tr></thead>
                        <tbody>
                          {visibleLayerRows.map((row) => {
                            const summary = layerSummaries.find((layer) => layer.layerId === row.layerId);
                            return (
                              <tr key={row.id}>
                                <td title={`${row.layerName} · ${row.featureName}`}>{row.layerName} · {row.featureName}</td>
                                <td>{row.count.toLocaleString()}</td>
                                <td>{summary && summary.matched ? `${((row.count / summary.matched) * 100).toFixed(1)}%` : '—'}</td>
                                <td>{row.meanValue === null ? '—' : fmt(row.meanValue)}</td>
                                <td><button type="button" className="link-btn" onClick={() => openDrill('feature', `${row.layerName} · ${row.featureName}`, row.pointIds)}>Drill</button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="stat-empty-note">
                      No points fall inside the visible feature polygons. Check the layer coordinate system (WGS84) and
                      the point location.
                    </div>
                  )}
                  {layerRows.length > 10 && (
                    <button type="button" className="link-btn" onClick={() => setShowAllLayers((value) => !value)}>
                      {showAllLayers ? 'Show top 10 features' : `Show all ${layerRows.length} features`}
                    </button>
                  )}
                  <div className="stat-empty-note">
                    {layerSummaries.map((layer) => (
                      <div key={layer.layerId} id={`layer-${slug(layer.layerName)}`}>
                        {layer.layerName}: {layer.matched.toLocaleString()} matched · {layer.unmatched.toLocaleString()} outside
                        {layer.attribution ? ` · ${layer.attribution}` : ''}
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="stat-heading">Point detail</div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Nearest point records">
                  <thead><tr><th>Row</th><th>Latitude</th><th>Longitude</th><th>Distance</th><th>{measure || 'Measure'}</th><th>Group</th></tr></thead>
                  <tbody>
                    {nearest.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.id}</td>
                        <td>{entry.point.lat.toFixed(5)}</td>
                        <td>{entry.point.lon.toFixed(5)}</td>
                        <td>{km(entry.distanceKm)}</td>
                        <td>{entry.point.value === null ? '—' : fmt(entry.point.value)}</td>
                        <td title={entry.point.category}>{entry.point.category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="stat-empty-note">
                Showing the {nearest.length} nearest {drill ? 'drilled' : 'scoped'} points to the analysis centre.
              </div>
            </>
          )}

          <div className="fp-note">
            Spatial statistics are computed locally on valid WGS84 coordinates. Nearest-neighbour distances use
            haversine kilometres; the Clark–Evans index compares the observed mean with the value expected for a random
            pattern in the point bounding box. Grid cells are square kilometres in a local projection around the centroid.
            Hotspots use DBSCAN with haversine neighbourhoods; the minimum count includes the seed point. Quadrants are
            counted around the point centroid with a χ² test on three degrees of freedom. Moran's I uses row-standardized
            k-nearest-neighbour weights and a normal approximation; it is a pattern indicator, not a formal causal test.
            Map-layer matching uses point-in-polygon on the visible feature layers and reports points outside each layer.
            Industry-specific reservoir, pipeline-network and asset-topology models are integration-backed: import the
            domain geometry as a local feature layer or connect a domain service, then use the same overlay and drill-down.
          </div>
        </>
      )}

      <IndustrialSpatial rows={rows} columns={columns} mapLayers={mapLayers} />
    </section>
  );
}

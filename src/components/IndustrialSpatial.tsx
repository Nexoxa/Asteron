import { useMemo, useState } from 'react';
import type { Column, Row } from '../lib/types';
import type { MapLayer } from '../lib/geo';
import { findCoordinateColumns } from '../lib/spatial';
import {
  assetTypeCounts,
  extractIndustrialAssets,
  findIndustrialColumns,
  monitorAssets,
  pipelineCorridor,
  pipelineNetwork,
  siteCoverage,
} from '../lib/industrialSpatial';

type Props = {
  rows: Row[];
  columns: Column[];
  mapLayers?: MapLayer[];
};

function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function km(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value < 1) return `${(value * 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })} m`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} km`;
}

function share(part: number, total: number): string {
  return total ? `${((part / total) * 100).toFixed(1)}%` : '—';
}

const SITE_TYPE_PATTERN = /distribution|centre|center|facility|depot|plant|warehouse|dc|hub|terminal|refinery|yard/i;

export default function IndustrialSpatial({ rows, columns, mapLayers = [] }: Props) {
  const coordinateGuess = useMemo(() => findCoordinateColumns(columns), [columns]);
  const columnGuess = useMemo(() => findIndustrialColumns(columns), [columns]);
  const [latOverride, setLatOverride] = useState<string | null>(null);
  const [lonOverride, setLonOverride] = useState<string | null>(null);
  const [assetOverride, setAssetOverride] = useState<string | null>(null);
  const [typeOverride, setTypeOverride] = useState<string | null>(null);
  const [statusOverride, setStatusOverride] = useState<string | null>(null);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [measureOverride, setMeasureOverride] = useState<string | null>(null);
  const [siteTypeOverride, setSiteTypeOverride] = useState<string[] | null>(null);
  const [coverageKm, setCoverageKm] = useState('500');
  const [corridorKm, setCorridorKm] = useState('50');
  const [staleDays, setStaleDays] = useState('30');
  const [asOfOverride, setAsOfOverride] = useState<string | null>(null);

  const latColumn = latOverride ?? coordinateGuess?.lat ?? '';
  const lonColumn = lonOverride ?? coordinateGuess?.lon ?? '';
  const assetColumn = assetOverride ?? columnGuess.asset;
  const typeColumn = typeOverride ?? columnGuess.type;
  const statusColumn = statusOverride ?? columnGuess.status;
  const dateColumn = dateOverride ?? columnGuess.date;
  const measureColumn = measureOverride ?? columnGuess.measure;

  const extraction = useMemo(
    () =>
      extractIndustrialAssets(rows, latColumn, lonColumn, {
        asset: assetColumn,
        type: typeColumn,
        status: statusColumn,
        date: dateColumn,
        measure: measureColumn,
      }),
    [rows, latColumn, lonColumn, assetColumn, typeColumn, statusColumn, dateColumn, measureColumn]
  );
  const assets = extraction.assets;
  const types = useMemo(() => assetTypeCounts(assets), [assets]);

  const siteTypes = useMemo(() => {
    if (siteTypeOverride) return siteTypeOverride;
    // Only facility-like types become sites by default; a well table should not
    // silently treat one production status as a depot.
    return types.filter((entry) => SITE_TYPE_PATTERN.test(entry.label)).map((entry) => entry.label);
  }, [siteTypeOverride, types]);

  const sites = useMemo(() => assets.filter((asset) => siteTypes.includes(asset.type)), [assets, siteTypes]);
  const demand = useMemo(() => assets.filter((asset) => !siteTypes.includes(asset.type)), [assets, siteTypes]);
  const coverage = useMemo(
    () => siteCoverage(demand, sites, Number(coverageKm) || 0),
    [demand, sites, coverageKm]
  );

  const latestDate = useMemo(() => {
    const dates = assets
      .map((asset) => asset.lastSeen)
      .filter((value): value is string => Boolean(value))
      .sort();
    return dates[dates.length - 1] ?? new Date().toISOString().slice(0, 10);
  }, [assets]);
  const asOf = asOfOverride ?? latestDate;
  const monitoring = useMemo(
    () => monitorAssets(assets, asOf, Number(staleDays) || 0),
    [assets, asOf, staleDays]
  );

  const network = useMemo(() => pipelineNetwork(mapLayers), [mapLayers]);
  const corridor = useMemo(
    () => pipelineCorridor(assets, network.segments, Number(corridorKm) || 0),
    [assets, network.segments, corridorKm]
  );

  const toggleSiteType = (label: string) => {
    const next = siteTypes.includes(label) ? siteTypes.filter((entry) => entry !== label) : [...siteTypes, label];
    setSiteTypeOverride(next);
  };

  const coordinateReady = Boolean(latColumn && lonColumn && latColumn !== lonColumn);
  const typeOptions = types.map((entry) => entry.label);

  return (
    <section className="industrial-assets" aria-label="Industrial assets">
      <div className="stat-heading">Industrial assets</div>
      <div className="stat-empty-note">
        Facility, well, store and distribution-centre points with site coverage, activity monitoring and pipeline
        corridors. Everything is computed locally on valid WGS84 coordinates; no row or geometry is sent anywhere.
      </div>

      <div className="spatial-fields">
        {(
          [
            ['Latitude', latColumn, setLatOverride, columns.map((column) => column.name)],
            ['Longitude', lonColumn, setLonOverride, columns.map((column) => column.name)],
            ['Asset id', assetColumn, setAssetOverride, columns.map((column) => column.name)],
            ['Asset type', typeColumn, setTypeOverride, columns.map((column) => column.name)],
            ['Status', statusColumn, setStatusOverride, columns.map((column) => column.name)],
            ['Last activity', dateColumn, setDateOverride, columns.filter((column) => column.type === 'date').map((column) => column.name)],
            [
              'Measure',
              measureColumn,
              setMeasureOverride,
              columns.filter((column) => column.type === 'number').map((column) => column.name),
            ],
          ] as const
        ).map(([label, value, setter, options]) => (
          <label className="stat-prob-field" key={label}>
            <span>{label}</span>
            <select
              value={value}
              onChange={(event) => setter(event.target.value)}
              aria-label={`Industrial ${label.toLowerCase()} column`}
            >
              <option value="">{label === 'Measure' ? 'None' : 'Auto'}</option>
              {options.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {!coordinateReady ? (
        <div className="data-empty">
          Choose a latitude and a different longitude column. Asset rows use the same WGS84 coordinates as the map.
        </div>
      ) : !assets.length ? (
        <div className="data-empty">
          {rows.length
            ? 'No rows in the current scope have valid WGS84 coordinates for an asset register.'
            : 'There are no rows in the current statistics scope.'}
        </div>
      ) : (
        <>
          {extraction.skipped > 0 && (
            <div className="stat-empty-note">
              {extraction.skipped.toLocaleString()} row{extraction.skipped === 1 ? '' : 's'} skipped for missing or
              out-of-range coordinates.
            </div>
          )}

          <div className="stat-grid industrial-summary">
            <div className="stat-cell"><span className="stat-label">Assets</span><span className="stat-value">{assets.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Asset types</span><span className="stat-value">{types.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Sites</span><span className="stat-value">{sites.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Demand points</span><span className="stat-value">{demand.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Coverage</span><span className="stat-value">{share(coverage.covered, demand.length)}</span></div>
            <div className="stat-cell"><span className="stat-label">Stale assets</span><span className="stat-value">{monitoring.stale.length.toLocaleString()}</span></div>
            <div className="stat-cell"><span className="stat-label">Pipeline network</span><span className="stat-value">{km(network.totalKm)}</span></div>
            <div className="stat-cell"><span className="stat-label">Assets near pipeline</span><span className="stat-value">{corridor.within.length.toLocaleString()}</span></div>
          </div>

          <div className="stat-heading">Asset register by type</div>
          <div className="spatial-table-wrap">
            <table className="stat-test-table spatial-table" aria-label="Assets by industrial type">
              <thead>
                <tr><th>Type</th><th>Assets</th><th>Share</th><th>{measureColumn || 'Measure total'}</th><th>Newest activity</th></tr>
              </thead>
              <tbody>
                {types.map((entry) => {
                  const members = assets.filter((asset) => asset.type === entry.label);
                  const values = members.map((asset) => asset.value).filter((value): value is number => value !== null);
                  const total = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
                  const seen = members
                    .map((asset) => asset.lastSeen)
                    .filter((value): value is string => Boolean(value))
                    .sort();
                  const newest = seen[seen.length - 1];
                  return (
                    <tr key={entry.label}>
                      <td title={entry.label}>{entry.label}</td>
                      <td>{entry.count.toLocaleString()}</td>
                      <td>{share(entry.count, assets.length)}</td>
                      <td>{total === null ? '—' : fmt(total, 0)}</td>
                      <td>{newest ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="stat-heading">Site coverage · nearest facility</div>
          <div className="industrial-site-types" role="group" aria-label="Site asset types used as coverage sites">
            {typeOptions.map((label) => (
              <label key={label} className="industrial-site-type">
                <input
                  type="checkbox"
                  checked={siteTypes.includes(label)}
                  onChange={() => toggleSiteType(label)}
                  aria-label={`Treat ${label} as a site`}
                />
                <span>{label}</span>
                <em>{types.find((entry) => entry.label === label)?.count.toLocaleString()}</em>
              </label>
            ))}
          </div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>Coverage radius (km)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={coverageKm}
                onChange={(event) => setCoverageKm(event.target.value)}
                aria-label="Industrial coverage radius in kilometres"
              />
            </label>
          </div>

          {!sites.length ? (
            <div className="stat-empty-note">Tick at least one asset type to use as a site or distribution centre.</div>
          ) : !demand.length ? (
            <div className="stat-empty-note">Every asset is treated as a site; untick a type to add demand points.</div>
          ) : (
            <>
              <div className="spatial-scope-summary">
                <strong>{coverage.covered.toLocaleString()} of {demand.length.toLocaleString()} covered</strong>
                <span>{share(coverage.covered, demand.length)} inside {km(coverage.coverageKm)}</span>
                <span>mean {km(coverage.meanKm)}</span>
                <span>median {km(coverage.medianKm)}</span>
                <span>p90 {km(coverage.p90Km)}</span>
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Load per coverage site">
                  <thead>
                    <tr><th>Site</th><th>Type</th><th>Assigned</th><th>Covered</th><th>Mean km</th><th>{measureColumn || 'Measure sum'}</th></tr>
                  </thead>
                  <tbody>
                    {coverage.sites.slice(0, 10).map((site) => (
                      <tr key={site.siteId}>
                        <td title={site.siteName}>{site.siteName}</td>
                        <td title={site.type}>{site.type}</td>
                        <td>{site.assigned.toLocaleString()}</td>
                        <td>{site.covered.toLocaleString()}</td>
                        <td>{km(site.meanKm)}</td>
                        <td>{site.valueSum === null ? '—' : fmt(site.valueSum, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {coverage.farthest.length > 0 && (
                <>
                  <div className="stat-empty-note">
                    {coverage.uncovered.toLocaleString()} demand point{coverage.uncovered === 1 ? '' : 's'} outside the
                    coverage radius. Straight-line kilometres; routed road distances need a routing service.
                  </div>
                  <div className="spatial-table-wrap">
                    <table className="stat-test-table spatial-table" aria-label="Demand points outside the coverage radius">
                      <thead>
                        <tr><th>Farthest demand</th><th>Nearest site</th><th>Distance</th></tr>
                      </thead>
                      <tbody>
                        {coverage.farthest.map((entry) => (
                          <tr key={entry.id}>
                            <td title={entry.asset}>{entry.asset}</td>
                            <td title={entry.siteName}>{entry.siteName}</td>
                            <td>{km(entry.distanceKm)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}

          <div className="stat-heading">Geographical asset monitoring</div>
          <div className="spatial-fields">
            <label className="stat-prob-field">
              <span>As of</span>
              <input
                type="date"
                value={asOf}
                onChange={(event) => setAsOfOverride(event.target.value)}
                aria-label="Industrial monitoring reference date"
              />
            </label>
            <label className="stat-prob-field">
              <span>Stale after (days)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={staleDays}
                onChange={(event) => setStaleDays(event.target.value)}
                aria-label="Industrial stale threshold in days"
              />
            </label>
          </div>
          {!dateColumn ? (
            <div className="stat-empty-note">
              Choose a date column to age each asset from its last activity. Status and coordinates still describe the
              register.
            </div>
          ) : (
            <>
              <div className="spatial-scope-summary">
                <strong>{monitoring.stale.length.toLocaleString()} stale</strong>
                <span>{monitoring.fresh.toLocaleString()} fresh</span>
                <span>median age {fmt(monitoring.medianAgeDays, 0)} d</span>
                <span>{monitoring.undated.toLocaleString()} undated</span>
              </div>
              {monitoring.oldest.length ? (
                <div className="spatial-table-wrap">
                  <table className="stat-test-table spatial-table" aria-label="Oldest industrial assets by last activity">
                    <thead>
                      <tr><th>Asset</th><th>Type</th><th>Status</th><th>Last activity</th><th>Age days</th></tr>
                    </thead>
                    <tbody>
                      {monitoring.oldest.map((entry) => (
                        <tr key={entry.id} className={entry.ageDays > monitoring.staleDays ? 'industrial-stale' : ''}>
                          <td title={entry.asset}>{entry.asset}</td>
                          <td title={entry.type}>{entry.type}</td>
                          <td>{entry.status}</td>
                          <td>{entry.lastSeen}</td>
                          <td>{entry.ageDays.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="stat-empty-note">No assets have a readable activity date in this scope.</div>
              )}
            </>
          )}

          <div className="stat-heading">Pipeline network</div>
          {!network.segments.length ? (
            <div className="stat-empty-note">
              Load a WGS84 GeoJSON <code>LineString</code> or <code>MultiLineString</code> layer through{' '}
              <strong>File → Map layers…</strong> to measure pipeline length and find assets along the corridor.
            </div>
          ) : (
            <>
              <div className="spatial-scope-summary">
                <strong>{network.segments.length.toLocaleString()} segments</strong>
                <span>{km(network.totalKm)} total</span>
                <span>{network.layers.length} line layer{network.layers.length === 1 ? '' : 's'}</span>
              </div>
              <div className="spatial-fields">
                <label className="stat-prob-field">
                  <span>Corridor width (km)</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={corridorKm}
                    onChange={(event) => setCorridorKm(event.target.value)}
                    aria-label="Pipeline corridor width in kilometres"
                  />
                </label>
              </div>
              <div className="spatial-table-wrap">
                <table className="stat-test-table spatial-table" aria-label="Pipeline segments and assets in corridor">
                  <thead>
                    <tr><th>Segment</th><th>Layer</th><th>Length</th><th>Assets</th><th>{measureColumn || 'Measure sum'}</th></tr>
                  </thead>
                  <tbody>
                    {corridor.segments.slice(0, 10).map((segment) => (
                      <tr key={segment.segmentId}>
                        <td title={segment.segmentName}>{segment.segmentName}</td>
                        <td title={segment.layerName}>{segment.layerName}</td>
                        <td>{km(segment.lengthKm)}</td>
                        <td>{segment.assets.toLocaleString()}</td>
                        <td>{segment.valueSum === null ? '—' : fmt(segment.valueSum, 0)}</td>
                      </tr>
                    ))}
                    {!corridor.segments.length && <tr><td colSpan={5}>No pipeline segments in visible line layers.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="stat-empty-note">
                {corridor.within.length.toLocaleString()} of {assets.length.toLocaleString()} assets within{' '}
                {km(corridor.corridorKm)} of the nearest segment · {corridor.outside.toLocaleString()} outside.
              </div>
              {corridor.within.length > 0 && (
                <div className="spatial-table-wrap">
                  <table className="stat-test-table spatial-table" aria-label="Assets inside the pipeline corridor">
                    <thead>
                      <tr><th>Asset</th><th>Type</th><th>Segment</th><th>Distance</th></tr>
                    </thead>
                    <tbody>
                      {corridor.within
                        .slice()
                        .sort((a, b) => a.distanceKm - b.distanceKm)
                        .slice(0, 8)
                        .map((match) => (
                          <tr key={match.id}>
                            <td title={match.asset}>{match.asset}</td>
                            <td title={match.type}>{match.type}</td>
                            <td title={`${match.layerName} · ${match.segmentName}`}>{match.segmentName}</td>
                            <td>{km(match.distanceKm)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          <div className="fp-note">
            Site coverage assigns each demand point to its nearest site by great-circle distance and counts the share
            inside the coverage radius; each site row also shows its assigned load. Asset monitoring ages each asset from
            the chosen last-activity date against the as-of day and flags anything older than the stale threshold. The
            pipeline network reads visible line layers (GeoJSON LineString or MultiLineString), sums great-circle segment
            lengths, and measures each asset against the nearest segment with a local point-to-segment projection.
            Reservoir zone geometry, pipeline flow and connectivity, routed road distances and live asset feeds need
            domain geometry or an operator service; see <code>docs/industrial-spatial.md</code>.
          </div>
        </>
      )}
    </section>
  );
}

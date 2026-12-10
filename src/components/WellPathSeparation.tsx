import { useMemo } from 'react';
import type { Column, Row } from '../lib/types';
import { analyzeWellPaths, findSurveyColumns, surveyWells } from '../lib/wellPath';

type Props = { rows: Row[]; columns: Column[] };

const COLORS = ['#2ba3ae', '#c25a4a', '#2f5fa8', '#b7791f', '#6b4c9a', '#3d7a4f'];

const fmt = (value: number, digits = 0): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

function distance(ft: number): string {
  return ft >= 1000 ? `${fmt(ft)} ft · ${fmt(ft * 0.3048)} m` : `${fmt(ft, 1)} ft · ${fmt(ft * 0.3048, 1)} m`;
}

export default function WellPathSeparation({ rows, columns }: Props) {
  const guess = useMemo(() => findSurveyColumns(columns), [columns]);
  const hasSurvey = Boolean(
    guess.well &&
      guess.md &&
      ((guess.tvd && guess.northing && guess.easting) || (guess.inclination && guess.azimuth)),
  );
  const wells = useMemo(() => (hasSurvey ? surveyWells(rows, guess) : []), [hasSurvey, rows, guess]);
  const analysis = useMemo(() => analyzeWellPaths(wells), [wells]);

  if (!hasSurvey) return null;

  if (wells.length < 2) {
    return (
      <div className="well-path">
        <div className="stat-heading">Well path separation</div>
        <div className="stat-empty-note">
          Survey separation needs at least two wells with two or more stations in the current scope.
        </div>
        <div className="fp-note">
          A well needs measured depth plus either TVD, northing and easting, or inclination and azimuth.
        </div>
      </div>
    );
  }

  const width = 360;
  const height = 210;
  const pad = 26;
  const norths = analysis.wells.flatMap((well) => well.stations.map((station) => station.northing));
  const easts = analysis.wells.flatMap((well) => well.stations.map((station) => station.easting));
  const minNorth = Math.min(...norths);
  const maxNorth = Math.max(...norths);
  const minEast = Math.min(...easts);
  const maxEast = Math.max(...easts);
  const span = Math.max(maxNorth - minNorth, maxEast - minEast, 1);
  const scale = (width - pad * 2) / span;
  const offsetX = (width - (maxEast - minEast) * scale) / 2;
  const offsetY = (height - (maxNorth - minNorth) * scale) / 2;
  const x = (easting: number) => offsetX + (easting - minEast) * scale;
  const y = (northing: number) => height - offsetY - (northing - minNorth) * scale;
  const colorFor = new Map(analysis.wells.map((well, index) => [well.well, COLORS[index % COLORS.length]]));
  const closest = analysis.closest;

  return (
    <div className="well-path">
      <div className="stat-heading">Well path separation</div>
      <div className="stat-empty-note">
        Shortest 3D distance between directional survey paths. Each path is a straight segment between stations.
      </div>
      <div className="stat-grid well-path-summary">
        <div className="stat-cell"><div className="stat-label">SURVEY WELLS</div><div className="stat-value">{analysis.wells.length}</div></div>
        <div className="stat-cell"><div className="stat-label">STATIONS</div><div className="stat-value">{analysis.stations}</div></div>
        <div className="stat-cell">
          <div className="stat-label">MIN SEPARATION</div>
          <div className="stat-value">{closest ? distance(closest.distanceFt) : '—'}</div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">CLOSEST PAIR</div>
          <div className="stat-value well-path-pair-label" title={closest ? `${closest.a} · ${closest.b}` : undefined}>
            {closest ? `${closest.a} · ${closest.b}` : '—'}
          </div>
        </div>
      </div>
      <div className="well-path-chart">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Plan view of directional survey well paths">
          <rect x="0" y="0" width={width} height={height} fill="#f7fafb" rx="4" />
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line
              key={`grid-${fraction}`}
              x1={pad}
              x2={width - pad}
              y1={pad + (height - pad * 2) * fraction}
              y2={pad + (height - pad * 2) * fraction}
              stroke="#e5edf0"
              strokeDasharray="2 4"
            />
          ))}
          {closest && (
            <line
              x1={x(closest.aEasting)}
              y1={y(closest.aNorthing)}
              x2={x(closest.bEasting)}
              y2={y(closest.bNorthing)}
              stroke="#c25a4a"
              strokeWidth="1.4"
              strokeDasharray="4 3"
            />
          )}
          {analysis.wells.map((well) => {
            const path = well.stations.map((station) => `${x(station.easting)},${y(station.northing)}`).join(' ');
            const first = well.stations[0];
            return (
              <g key={well.well}>
                <polyline points={path} fill="none" stroke={colorFor.get(well.well)} strokeWidth="2.4" strokeLinecap="round" />
                <circle cx={x(first.easting)} cy={y(first.northing)} r="3" fill="#fff" stroke={colorFor.get(well.well)} strokeWidth="1.8" />
                <text
                  x={x(well.stations[well.stations.length - 1].easting) + 4}
                  y={y(well.stations[well.stations.length - 1].northing) + 3}
                  fontSize="8"
                  fill={colorFor.get(well.well)}
                >
                  {well.well}
                </text>
              </g>
            );
          })}
          <text x="6" y={height - 7} fontSize="8" fill="#8494a0">Plan view · north up</text>
        </svg>
      </div>
      <div className="well-path-legend">
        {analysis.wells.map((well) => (
          <span key={well.well} className="well-path-legend-item">
            <span className="well-path-swatch" style={{ background: colorFor.get(well.well) }} />
            {well.well} · {well.facility}
          </span>
        ))}
      </div>
      {closest && (
        <div className="stat-empty-note">
          Closest approach: {closest.a} at {fmt(closest.aMd)} ft MD (TVD {fmt(closest.aTvd)} ft) and {closest.b} at{' '}
          {fmt(closest.bMd)} ft MD (TVD {fmt(closest.bTvd)} ft). {analysis.within1000Ft} pair
          {analysis.within1000Ft === 1 ? '' : 's'} within 1,000 ft; {analysis.within500Ft} within 500 ft.
        </div>
      )}
      <div className="well-path-table">
        <table className="stat-test-table spatial-table" aria-label="Closest well path separations">
          <thead>
            <tr>
              <th>Wells</th>
              <th>Separation</th>
              <th>A MD ft</th>
              <th>B MD ft</th>
              <th>A TVD ft</th>
              <th>B TVD ft</th>
            </tr>
          </thead>
          <tbody>
            {analysis.pairs.slice(0, 8).map((pair) => (
              <tr key={`${pair.a}|${pair.b}`}>
                <td title={`${pair.a} · ${pair.b}`}>{pair.a} · {pair.b}</td>
                <td>{distance(pair.distanceFt)}</td>
                <td>{fmt(pair.aMd)}</td>
                <td>{fmt(pair.bMd)}</td>
                <td>{fmt(pair.aTvd)}</td>
                <td>{fmt(pair.bTvd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="fp-note">
        {guess.tvd && guess.northing && guess.easting
          ? 'TVD, northing and easting are used as supplied.'
          : 'TVD, northing and easting are calculated from measured depth, inclination and azimuth with the minimum-curvature method.'}{' '}
        Separation is the shortest distance between station-to-station segments in 3D. Survey error and curved-path
        uncertainty are not modelled; this is a geometric comparison, not a regulatory collision standard.
      </div>
    </div>
  );
}

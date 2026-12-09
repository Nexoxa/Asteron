import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Row } from '../lib/types';
import type { EnergyColumns } from '../lib/energy';
import { analyzeSpacing, spacingWells } from '../lib/wellSpacing';

type Props = {
  rows: Row[];
  columns: EnergyColumns;
};

const FORMATION_COLORS = ['#2ba3ae', '#c25a4a', '#2f5fa8', '#b7791f', '#6b4c9a', '#3d7a4f'];

function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

export default function WellSpacing({ rows, columns }: Props) {
  const [group, setGroup] = useState('');
  const [rot, setRot] = useState({ yaw: -0.6, pitch: 0.34 });
  const dragRef = useRef<{ sx: number; sy: number; yaw: number; pitch: number } | null>(null);

  const allWells = useMemo(
    () => spacingWells(rows, columns),
    [rows, columns.well, columns.date, columns.latitude, columns.longitude, columns.depth, columns.facility, columns.formation]
  );

  const facilities = useMemo(() => Array.from(new Set(allWells.map((well) => well.facility))).sort(), [allWells]);
  const formations = useMemo(() => Array.from(new Set(allWells.map((well) => well.formation))).sort(), [allWells]);
  const options = useMemo(
    () => [
      { value: 'all', label: 'All wells' },
      ...facilities.map((name) => ({ value: `facility:${name}`, label: `Facility · ${name}` })),
      ...formations.map((name) => ({ value: `formation:${name}`, label: `Formation · ${name}` })),
    ],
    [facilities, formations]
  );
  const defaultGroup = facilities.length ? `facility:${facilities[0]}` : 'all';
  const active = options.some((option) => option.value === group) ? group : defaultGroup;
  const selected = useMemo(() => {
    if (active === 'all') return allWells;
    const [kind, ...rest] = active.split(':');
    const value = rest.join(':');
    return allWells.filter((well) => (kind === 'facility' ? well.facility : well.formation) === value);
  }, [allWells, active]);

  const analysis = useMemo(() => analyzeSpacing(selected), [selected]);
  const colorFor = useMemo(() => {
    const names = Array.from(new Set(allWells.map((well) => well.formation)));
    return new Map(names.map((name, index) => [name, FORMATION_COLORS[index % FORMATION_COLORS.length]]));
  }, [allWells]);

  if (!columns.latitude || !columns.longitude || !columns.depth) {
    return (
      <div className="well-spacing">
        <div className="stat-heading">Well spacing (3D)</div>
        <div className="stat-empty-note">
          Choose the latitude, longitude and depth columns to analyse 3D well spacing.
        </div>
      </div>
    );
  }

  if (selected.length < 2) {
    return (
      <div className="well-spacing">
        <div className="stat-heading">Well spacing (3D)</div>
        <div className="stat-empty-note">
          Well spacing needs at least two wells with coordinates and a total depth in the current scope.
        </div>
      </div>
    );
  }

  const width = 340;
  const height = 210;
  const cx = width / 2;
  const cy = height / 2 - 4;
  const radius = Math.min(width, height) * 0.36;
  const span = Math.max(
    ...analysis.wells.map((well) => Math.abs(well.eastKm) * 2),
    ...analysis.wells.map((well) => Math.abs(well.northKm) * 2),
    0.001
  );
  const depthRange = Math.max((analysis.depthRangeFt?.max ?? 0) - (analysis.depthRangeFt?.min ?? 0), 1);
  const depthScale = 0.85;

  const normalized = analysis.wells.map((well) => ({
    well,
    nx: well.eastKm / (span / 2),
    ny: well.northKm / (span / 2),
    nz: ((well.depthFt - (analysis.depthRangeFt?.min ?? 0)) / depthRange) * depthScale,
  }));

  const project = (nx: number, ny: number, nz: number) => {
    const { yaw, pitch } = rot;
    const x1 = nx * Math.cos(yaw) + nz * Math.sin(yaw);
    const z1 = -nx * Math.sin(yaw) + nz * Math.cos(yaw);
    const y2 = ny * Math.cos(pitch) - z1 * Math.sin(pitch);
    return { x: cx + x1 * radius, y: cy - y2 * radius, depth: ny * Math.sin(pitch) + z1 * Math.cos(pitch) };
  };

  const points = normalized.map((entry) => ({ ...entry, p: project(entry.nx, entry.ny, entry.nz) }));
  const pointByName = new Map(points.map((entry) => [entry.well.well, entry.p]));
  const links = new Map<string, { a: string; b: string }>();
  for (const neighbor of analysis.neighbors) {
    const [a, b] = [neighbor.well, neighbor.other].sort();
    links.set(`${a}|${b}`, { a, b });
  }

  const plane = [
    project(-1, -1, 0),
    project(1, -1, 0),
    project(1, 1, 0),
    project(-1, 1, 0),
  ];
  const depthLabel = project(-1, -1, depthScale);
  const exaggeration = depthRange > 0 ? (depthScale * span) / (2 * depthRange * 0.0003048) : null;

  const stop = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
  };

  return (
    <div className="well-spacing">
      <div className="stat-heading">Well spacing (3D)</div>
      <div className="stat-empty-note">
        Nearest-neighbour spacing between wellheads at total depth, with the surface hull and stacked-well check.
        Drag the 3D view to rotate it.
      </div>
      <div className="spatial-fields">
        <label className="stat-prob-field">
          <span>Spacing group</span>
          <select value={active} onChange={(event) => setGroup(event.target.value)} aria-label="Well spacing group">
            {options.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="stat-grid well-spacing-summary">
        <div className="stat-cell"><span className="stat-label">Wells</span><span className="stat-value">{analysis.wells.length}</span></div>
        <div className="stat-cell"><span className="stat-label">Closest 3D</span><span className="stat-value">{analysis.closest ? `${fmt(analysis.closest.distance3dKm, 2)} km` : '—'}</span></div>
        <div className="stat-cell"><span className="stat-label">Mean nearest</span><span className="stat-value">{fmt(analysis.meanNearestKm, 2)} km</span></div>
        <div className="stat-cell"><span className="stat-label">Median nearest</span><span className="stat-value">{fmt(analysis.medianNearestKm, 2)} km</span></div>
        <div className="stat-cell"><span className="stat-label">Hull area</span><span className="stat-value">{analysis.hullAreaKm2 === null ? '—' : `${fmt(analysis.hullAreaKm2, 1)} km²`}</span></div>
        <div className="stat-cell"><span className="stat-label">Acres / well</span><span className="stat-value">{analysis.acresPerWell === null ? '—' : fmt(analysis.acresPerWell, 0)}</span></div>
        <div className="stat-cell"><span className="stat-label">Stacked pairs</span><span className="stat-value">{analysis.stackedPairs}</span></div>
        <div className="stat-cell"><span className="stat-label">Pairs scanned</span><span className="stat-value">{analysis.pairs.length}</span></div>
      </div>

      {active === 'all' && facilities.length > 1 && (
        <div className="stat-empty-note">
          All wells span {facilities.length} facilities, so the hull is a regional envelope. Choose a facility for pad
          spacing.
        </div>
      )}

      <figure className="stat-chart well-spacing-chart">
        <figcaption>Wellheads and total depth · {analysis.wells.length} wells</figcaption>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Rotatable 3D well spacing view with wellhead locations and total depth"
          style={{ cursor: 'grab', touchAction: 'none' }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            dragRef.current = { sx: event.clientX, sy: event.clientY, yaw: rot.yaw, pitch: rot.pitch };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag) return;
            setRot({
              yaw: drag.yaw + (event.clientX - drag.sx) * 0.008,
              pitch: Math.max(-1.1, Math.min(1.1, drag.pitch + (event.clientY - drag.sy) * 0.008)),
            });
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onDoubleClick={() => setRot({ yaw: -0.6, pitch: 0.34 })}
        >
          <rect x={0} y={0} width={width} height={height} fill="#fcfdfd" />
          <polygon
            points={plane.map((corner) => `${corner.x},${corner.y}`).join(' ')}
            fill="#f3f7f8"
            stroke="#dde6ea"
            strokeWidth={1}
          />
          {links.size > 0 &&
            Array.from(links.values()).map((link) => {
              const a = pointByName.get(link.a);
              const b = pointByName.get(link.b);
              if (!a || !b) return null;
              return <line key={`${link.a}|${link.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#b8c5cc" strokeWidth={1} strokeDasharray="2 2" />;
            })}
          <line x1={plane[0].x} y1={plane[0].y} x2={depthLabel.x} y2={depthLabel.y} stroke="#c9d5db" strokeWidth={1.2} />
          {points.map((entry) => (
            <circle
              key={entry.well.well}
              cx={entry.p.x}
              cy={entry.p.y}
              r={4}
              fill={colorFor.get(entry.well.formation) ?? '#2ba3ae'}
              fillOpacity={0.85}
              stroke="#ffffff"
              strokeWidth={1}
            >
              <title>{`${entry.well.well} · ${entry.well.formation} · ${fmt(entry.well.depthFt, 0)} ft · nearest ${fmt(analysis.neighbors.find((neighbor) => neighbor.well === entry.well.well)?.distance3dKm ?? null, 2)} km`}</title>
            </circle>
          ))}
          <text x={plane[2].x + 6} y={plane[2].y + 12} fontSize={8} fill="#7a838f">E</text>
          <text x={plane[1].x + 6} y={plane[1].y + 12} fontSize={8} fill="#7a838f">N</text>
          <text x={depthLabel.x - 4} y={depthLabel.y + 10} fontSize={8} fill="#7a838f" textAnchor="end">depth</text>
          <text x={8} y={height - 7} fontSize={8} fill="#8a939d">drag to rotate · double-click reset</text>
          <text x={width - 8} y={height - 7} fontSize={8} fill="#8a939d" textAnchor="end">
            {exaggeration ? `depth ×${fmt(exaggeration, 0)}` : 'depth'}
          </text>
        </svg>
      </figure>

      <div className="spatial-table-wrap">
        <table className="stat-test-table spatial-table" aria-label="Closest well pairs in 3D">
          <thead>
            <tr><th>Well A</th><th>Well B</th><th>Surface km</th><th>Vertical m</th><th>3D km</th><th>Type</th></tr>
          </thead>
          <tbody>
            {analysis.pairs.slice(0, 8).map((pair) => (
              <tr key={`${pair.a}|${pair.b}`} className={pair.stacked ? 'well-spacing-stacked-row' : ''}>
                <td title={pair.a}>{pair.a}</td>
                <td title={pair.b}>{pair.b}</td>
                <td>{fmt(pair.surfaceKm, 2)}</td>
                <td>{fmt(pair.verticalM, 0)}</td>
                <td>{fmt(pair.distance3dKm, 2)}</td>
                <td>{pair.stacked ? 'Stacked' : 'Offset'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stat-empty-note">
        One wellhead per well at its latest date, at total depth. 3D distance is a straight line between those points, not
        the minimum wellbore separation; no directional survey is supplied. Hull area and acres per well are a spacing
        proxy. The view exaggerates depth so stacked wells remain visible.
      </div>
    </div>
  );
}

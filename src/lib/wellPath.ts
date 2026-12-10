import type { Column, Row } from './types';

/**
 * Directional survey well paths and minimum separation.
 *
 * Stations use measured depth (MD) in feet, inclination from vertical and
 * azimuth clockwise from north, both in degrees. If TVD/northing/easting are
 * supplied they are used directly; otherwise they are integrated with the
 * minimum-curvature method. Separation is the shortest distance between two
 * straight station-to-station segments in 3D.
 */

export type SurveyColumns = {
  well: string;
  facility: string;
  formation: string;
  md: string;
  inclination: string;
  azimuth: string;
  tvd: string;
  northing: string;
  easting: string;
};

export type SurveyStation = {
  md: number;
  inclination: number;
  azimuth: number;
  tvd: number;
  northing: number;
  easting: number;
};

export type SurveyWell = {
  well: string;
  facility: string;
  formation: string;
  stations: SurveyStation[];
};

export type SeparationPair = {
  a: string;
  b: string;
  distanceFt: number;
  distanceM: number;
  aMd: number;
  bMd: number;
  aTvd: number;
  bTvd: number;
  aNorthing: number;
  aEasting: number;
  bNorthing: number;
  bEasting: number;
};

export type WellPathAnalysis = {
  wells: SurveyWell[];
  pairs: SeparationPair[];
  stations: number;
  minDistanceFt: number | null;
  closest: SeparationPair | null;
  within500Ft: number;
  within1000Ft: number;
};

const norm = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const FT_TO_M = 0.3048;

function bestColumn(columns: Column[], patterns: RegExp[], type?: Column['type']): string {
  const ranked = columns
    .filter((column) => !type || column.type === type)
    .map((column) => ({ name: column.name, rank: patterns.findIndex((pattern) => pattern.test(norm(column.name))) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return ranked[0]?.name ?? '';
}

/** Guesses survey columns; requires a well and measured depth. */
export function findSurveyColumns(columns: Column[]): SurveyColumns {
  return {
    well: bestColumn(columns, [/^(well|wellname|wellid|wellnameid)$/, /^well/], 'string'),
    facility: bestColumn(columns, [/^(facility|site|pad|hub|area)$/, /(facility|pad|hub)/], 'string'),
    formation: bestColumn(columns, [/^(formation|reservoir|zone|play)$/, /(formation|reservoir|zone)/], 'string'),
    md: bestColumn(columns, [/^(md|measureddepth|measureddepthft)$/, /(measureddepth|mdft)/], 'number'),
    inclination: bestColumn(columns, [/^(inc|inclination|inclinationdeg)$/, /(inclination|incdeg)/], 'number'),
    azimuth: bestColumn(columns, [/^(az|azimuth|azimuthdeg)$/, /(azimuth|azdeg)/], 'number'),
    tvd: bestColumn(columns, [/^(tvd|tvdft|trueverticaldepth|trueverticaldepthft)$/, /(trueverticaldepth|tvd)/], 'number'),
    northing: bestColumn(columns, [/^(north|northing|northingft|n)$/, /(northing|northft)/], 'number'),
    easting: bestColumn(columns, [/^(east|easting|eastingft|e)$/, /(easting|eastft)/], 'number'),
  };
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Minimum-curvature station positions from MD, inclination and azimuth. */
export function minimumCurvature(stations: { md: number; inclination: number; azimuth: number }[]): SurveyStation[] {
  if (!stations.length) return [];
  const sorted = [...stations].sort((a, b) => a.md - b.md);
  const out: SurveyStation[] = [
    {
      ...sorted[0],
      tvd: 0,
      northing: 0,
      easting: 0,
    },
  ];
  for (let index = 1; index < sorted.length; index++) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    const dmd = current.md - previous.md;
    const i1 = rad(previous.inclination);
    const i2 = rad(current.inclination);
    const a1 = rad(previous.azimuth);
    const a2 = rad(current.azimuth);
    const cosDogleg = Math.cos(i2 - i1) - Math.sin(i1) * Math.sin(i2) * (1 - Math.cos(a2 - a1));
    const dogleg = Math.acos(Math.max(-1, Math.min(1, cosDogleg)));
    const ratio = dogleg < 1e-7 ? 1 : (2 / dogleg) * Math.tan(dogleg / 2);
    const dNorth = (dmd / 2) * (Math.sin(i1) * Math.cos(a1) + Math.sin(i2) * Math.cos(a2)) * ratio;
    const dEast = (dmd / 2) * (Math.sin(i1) * Math.sin(a1) + Math.sin(i2) * Math.sin(a2)) * ratio;
    const dTvd = (dmd / 2) * (Math.cos(i1) + Math.cos(i2)) * ratio;
    const last = out[out.length - 1];
    out.push({
      ...current,
      tvd: last.tvd + dTvd,
      northing: last.northing + dNorth,
      easting: last.easting + dEast,
    });
  }
  return out;
}

/** Groups stations by well and fills positions when they are not supplied. */
export function surveyWells(rows: Row[], columns: SurveyColumns): SurveyWell[] {
  if (!columns.well || !columns.md) return [];
  const buckets = new Map<string, { well: string; facility: string; formation: string; stations: { md: number; inclination: number; azimuth: number; tvd: number | null; northing: number | null; easting: number | null }[] }>();
  for (const row of rows) {
    const well = String(row[columns.well] ?? '').trim();
    if (!well) continue;
    const md = toNumber(row[columns.md]);
    if (md === null || md < 0) continue;
    const inclination = columns.inclination ? toNumber(row[columns.inclination]) ?? 0 : 0;
    const azimuth = columns.azimuth ? toNumber(row[columns.azimuth]) ?? 0 : 0;
    const bucket = buckets.get(well) ?? {
      well,
      facility: columns.facility ? String(row[columns.facility] ?? '').trim() || '—' : '—',
      formation: columns.formation ? String(row[columns.formation] ?? '').trim() || '—' : '—',
      stations: [],
    };
    bucket.stations.push({
      md,
      inclination,
      azimuth,
      tvd: columns.tvd ? toNumber(row[columns.tvd]) : null,
      northing: columns.northing ? toNumber(row[columns.northing]) : null,
      easting: columns.easting ? toNumber(row[columns.easting]) : null,
    });
    buckets.set(well, bucket);
  }

  const wells: SurveyWell[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.stations.length < 2) continue;
    const supplied = bucket.stations.every(
      (station) => station.tvd !== null && station.northing !== null && station.easting !== null,
    );
    const stations: SurveyStation[] = supplied
      ? bucket.stations
          .map((station) => ({
            md: station.md,
            inclination: station.inclination,
            azimuth: station.azimuth,
            tvd: station.tvd as number,
            northing: station.northing as number,
            easting: station.easting as number,
          }))
          .sort((a, b) => a.md - b.md)
      : minimumCurvature(bucket.stations);
    wells.push({ well: bucket.well, facility: bucket.facility, formation: bucket.formation, stations });
  }
  return wells.sort((a, b) => a.well.localeCompare(b.well));
}

type Vec = [number, number, number];

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, factor: number): Vec => [a[0] * factor, a[1] * factor, a[2] * factor];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec): number => Math.sqrt(dot(a, a));
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

type Closest = { distance: number; s: number; t: number; a: Vec; b: Vec };

/** Closest points between two finite segments. */
export function segmentDistance(p1: Vec, q1: Vec, p2: Vec, q2: Vec): Closest {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const epsilon = 1e-9;
  let s = 0;
  let t = 0;
  if (a <= epsilon && e <= epsilon) {
    // Both segments are points.
  } else if (a <= epsilon) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = dot(d1, r);
    if (e <= epsilon) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot(d1, d2);
      const denominator = a * e - b * b;
      s = denominator !== 0 ? clamp((b * f - c * e) / denominator, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const pointA = add(p1, scale(d1, s));
  const pointB = add(p2, scale(d2, t));
  return { distance: length(sub(pointA, pointB)), s, t, a: pointA, b: pointB };
}

/** Minimum separation between every pair of wells, plus threshold counts. */
export function analyzeWellPaths(wells: SurveyWell[]): WellPathAnalysis {
  const pairs: SeparationPair[] = [];
  for (let i = 0; i < wells.length; i++) {
    for (let j = i + 1; j < wells.length; j++) {
      const a = wells[i];
      const b = wells[j];
      let best: SeparationPair | null = null;
      for (let ai = 1; ai < a.stations.length; ai++) {
        const a0 = a.stations[ai - 1];
        const a1 = a.stations[ai];
        const av0: Vec = [a0.northing, a0.easting, a0.tvd];
        const av1: Vec = [a1.northing, a1.easting, a1.tvd];
        for (let bi = 1; bi < b.stations.length; bi++) {
          const b0 = b.stations[bi - 1];
          const b1 = b.stations[bi];
          const result = segmentDistance(av0, av1, [b0.northing, b0.easting, b0.tvd], [b1.northing, b1.easting, b1.tvd]);
          if (!best || result.distance < best.distanceFt) {
            const aTvd = a0.tvd + (a1.tvd - a0.tvd) * result.s;
            const bTvd = b0.tvd + (b1.tvd - b0.tvd) * result.t;
            best = {
              a: a.well,
              b: b.well,
              distanceFt: result.distance,
              distanceM: result.distance * FT_TO_M,
              aMd: a0.md + (a1.md - a0.md) * result.s,
              bMd: b0.md + (b1.md - b0.md) * result.t,
              aTvd,
              bTvd,
              aNorthing: result.a[0],
              aEasting: result.a[1],
              bNorthing: result.b[0],
              bEasting: result.b[1],
            };
          }
        }
      }
      if (best) pairs.push(best);
    }
  }
  pairs.sort((a, b) => a.distanceFt - b.distanceFt || a.a.localeCompare(b.a));
  const closest = pairs[0] ?? null;
  return {
    wells,
    pairs,
    stations: wells.reduce((total, well) => total + well.stations.length, 0),
    minDistanceFt: closest?.distanceFt ?? null,
    closest,
    within500Ft: pairs.filter((pair) => pair.distanceFt <= 500).length,
    within1000Ft: pairs.filter((pair) => pair.distanceFt <= 1000).length,
  };
}

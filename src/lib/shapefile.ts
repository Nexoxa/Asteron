import type { Column, Dataset, Row } from './types';
import { createMapLayer, type GeoFeature, type MapLayer } from './geo';

/**
 * ESRI Shapefile support, offline and dependency-free.
 *
 * A polygon or polyline layer becomes a `MapLayer`; a point layer becomes a
 * dataset with Latitude/Longitude columns so the existing map roles and marking
 * apply. Only WGS84 coordinates are accepted, because the bundled basemap is
 * WGS84 too.
 */

export type ShapefileInput = {
  name: string;
  shp: ArrayBuffer;
  dbf?: ArrayBuffer;
  prj?: string;
};

export type ShapefileResult = { layer: MapLayer } | { dataset: Dataset };

type Field = { name: string; type: string; length: number; decimals: number };
export type DbfTable = { fields: Field[]; records: Record<string, string | number | boolean>[] };

const WGS84 = /(GCS_)?WGS_?(19)?84|WGS 84|WGS84|EPSG[:"\s]*4326|4326/i;

/** Reads the DBF attribute table; a missing table still yields shapes. */
export function parseDbf(buffer: ArrayBuffer): DbfTable {
  const view = new DataView(buffer);
  if (view.byteLength < 32) throw new Error('The .dbf attribute table is truncated.');
  const recordCount = view.getUint32(4, true);
  const headerLength = view.getUint16(8, true);
  const recordLength = view.getUint16(10, true);
  if (headerLength < 32 || recordLength < 1) throw new Error('The .dbf header is invalid.');

  const fields: Field[] = [];
  for (let offset = 32; offset + 32 <= headerLength; offset += 32) {
    if (view.getUint8(offset) === 0x0d) break;
    const raw = new Uint8Array(buffer, offset, 11);
    const end = raw.indexOf(0);
    const name = decode(raw.subarray(0, end === -1 ? 11 : end)).trim();
    if (!name) continue;
    fields.push({
      name,
      type: String.fromCharCode(view.getUint8(offset + 11)),
      length: view.getUint8(offset + 16),
      decimals: view.getUint8(offset + 17),
    });
  }

  const records: Record<string, string | number | boolean>[] = [];
  let offset = headerLength;
  const recordTotal = Math.min(recordCount, Math.floor((view.byteLength - headerLength) / recordLength));
  for (let index = 0; index < recordTotal; index++) {
    if (view.getUint8(offset) === 0x2a) {
      offset += recordLength;
      continue;
    }
    const record: Record<string, string | number | boolean> = {};
    let cursor = offset + 1;
    for (const field of fields) {
      const bytes = new Uint8Array(buffer, cursor, field.length);
      record[field.name] = decodeField(bytes, field);
      cursor += field.length;
    }
    records.push(record);
    offset += recordLength;
  }
  return { fields, records };
}

function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function decodeField(bytes: Uint8Array, field: Field): string | number | boolean {
  const text = decode(bytes).replace(/\0/g, '').trim();
  switch (field.type) {
    case 'N':
    case 'F': {
      if (!text) return '';
      const value = Number(text);
      return Number.isFinite(value) ? value : text;
    }
    case 'D': {
      if (!/^\d{8}$/.test(text)) return text;
      return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
    }
    case 'L': {
      if (!text) return '';
      return /^[TtYy1]$/.test(text);
    }
    default:
      return text;
  }
}

/** Refuses a projection file that is not WGS84, naming what it declares. */
export function projectionError(prj?: string): string | null {
  if (!prj || !prj.trim()) return null;
  if (WGS84.test(prj)) return null;
  const declared = (prj.match(/PROJCS\["([^"]+)"/) ?? prj.match(/GEOGCS\["([^"]+)"/) ?? [])[1];
  return `This shapefile is ${declared ? `in "${declared}"` : 'in an unsupported projection'}, not WGS84. Reproject it to WGS84 (EPSG:4326) before loading.`;
}

export function parseShapefile({ name, shp, dbf, prj }: ShapefileInput): ShapefileResult {
  if (shp.byteLength < 100) throw new Error('The .shp file is truncated.');
  const view = new DataView(shp);
  if (view.getInt32(0, false) !== 9994) throw new Error('This is not an ESRI Shapefile: the file code is missing.');
  const projection = projectionError(prj);
  if (projection) throw new Error(projection);

  const shapeType = view.getInt32(32, true);
  const pointType = shapeType === 1 || shapeType === 11 || shapeType === 21;
  const polygonType = shapeType === 5 || shapeType === 15 || shapeType === 25;
  const lineType = shapeType === 3 || shapeType === 13 || shapeType === 23;
  if (!pointType && !polygonType && !lineType) {
    throw new Error(`Shape type ${shapeType} is not supported; export polygons, polylines or points instead.`);
  }

  const attributes = dbf ? parseDbf(dbf) : { fields: [], records: [] };
  const points: number[][] = [];
  const features: GeoFeature[] = [];

  let offset = 100;
  let index = 0;
  while (offset + 8 <= view.byteLength) {
    const words = view.getInt32(offset + 4, false);
    const start = offset + 8;
    const next = start + Math.max(0, words) * 2;
    if (next > view.byteLength) break;
    const record = attributes.records[index] ?? {};
    index++;
    offset = next;
    if (start + 4 > view.byteLength) break;
    const type = view.getInt32(start, true);
    if (type === 0) continue;
    if (type === 1 || type === 11) {
      if (start + 20 > view.byteLength) continue;
      points.push([view.getFloat64(start + 4, true), view.getFloat64(start + 12, true)]);
    } else if (type === 8) {
      const count = view.getInt32(start + 36, true);
      for (let p = 0; p < count; p++) {
        const base = start + 40 + p * 16;
        if (base + 16 > view.byteLength) break;
        points.push([view.getFloat64(base, true), view.getFloat64(base + 8, true)]);
      }
    } else if ((polygonType && (type === 5 || type === 15)) || (lineType && (type === 3 || type === 13 || type === 23))) {
      if (start + 44 > view.byteLength) continue;
      const parts = view.getInt32(start + 36, true);
      const count = view.getInt32(start + 40, true);
      // An area needs a ring; a line needs two vertices.
      if (parts < 1 || count < 3) continue;
      const starts: number[] = [];
      for (let p = 0; p < parts; p++) {
        const at = start + 44 + p * 4;
        if (at + 4 > view.byteLength) break;
        starts.push(view.getInt32(at, true));
      }
      if (!starts.length) continue;
      const base = start + 44 + parts * 4;
      const ring: number[][] = [];
      for (let p = 0; p < count; p++) {
        const at = base + p * 16;
        if (at + 16 > view.byteLength) break;
        ring.push([view.getFloat64(at, true), view.getFloat64(at + 8, true)]);
      }
      if (ring.length < 3) continue;
      const rings = starts.map((from, p) => ring.slice(from, starts[p + 1] ?? count)).filter((r) => r.length >= 3);
      if (!rings.length) continue;
      const label = featureName(record, features.length + 1);
      if (lineType) {
        const paths = starts
          .map((from, p) => ring.slice(from, starts[p + 1] ?? count))
          .filter((path) => path.length >= 2);
        if (!paths.length) continue;
        features.push({
          type: 'Feature',
          properties: { name: label, ...record },
          geometry:
            paths.length === 1
              ? { type: 'LineString', coordinates: paths[0] }
              : { type: 'MultiLineString', coordinates: paths },
        });
      } else {
        features.push({
          type: 'Feature',
          properties: { name: label, ...record },
          geometry: { type: 'Polygon', coordinates: rings },
        });
      }
    }
  }

  if (polygonType || lineType) {
    if (!features.length) {
      throw new Error(polygonType ? 'No polygons found in this shapefile.' : 'No polylines found in this shapefile.');
    }
    return { layer: createMapLayer({ name, features, source: 'ESRI Shapefile', attribution: 'Local shapefile' }) };
  }

  if (!points.length) throw new Error('No points found in this shapefile.');
  return { dataset: pointsDataset(name, attributes, points) };
}

function featureName(record: Record<string, string | number | boolean>, fallback: number): string {
  for (const key of Object.keys(record)) {
    if (/^(name|name_1|label|admin)$/i.test(key)) {
      const value = String(record[key] ?? '').trim();
      if (value) return value;
    }
  }
  const firstText = Object.values(record).find((value) => typeof value === 'string' && value.trim());
  return firstText ? String(firstText) : `Feature ${fallback}`;
}

function pointsDataset(
  name: string,
  attributes: DbfTable,
  points: number[][]
): Dataset {
  const typed = attributes.fields.map((field) => ({
    name: field.name,
    type: (field.type === 'N' || field.type === 'F' ? 'number' : field.type === 'D' ? 'date' : 'string') as Column['type'],
  }));
  const columns: Column[] = [
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
    ...typed,
  ];
  const rows: Row[] = points.map(([longitude, latitude], index) => ({
    __id: index,
    Latitude: Math.round(latitude * 1e6) / 1e6,
    Longitude: Math.round(longitude * 1e6) / 1e6,
    ...(attributes.records[index] ?? {}),
  }));
  return { name: `${name} points`, columns, rows };
}

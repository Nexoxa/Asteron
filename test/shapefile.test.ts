import { describe, expect, it } from 'vitest';
import { parseShapefile, projectionError } from '../src/lib/shapefile';

function header(shapeType: number, bytes: number): { view: DataView; buffer: ArrayBuffer } {
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  view.setInt32(0, 9994, false);
  view.setInt32(24, bytes / 2, false);
  view.setInt32(28, 1000, true);
  view.setInt32(32, shapeType, true);
  return { view, buffer };
}

function pointShp(points: [number, number][]): ArrayBuffer {
  const { view, buffer } = header(1, 100 + points.length * 28);
  points.forEach(([x, y], index) => {
    const offset = 100 + index * 28;
    view.setInt32(offset, index + 1, false);
    view.setInt32(offset + 4, 10, false);
    view.setInt32(offset + 8, 1, true);
    view.setFloat64(offset + 12, x, true);
    view.setFloat64(offset + 20, y, true);
  });
  return buffer;
}

/** One record per ring, which is how most polygon shapefiles are laid out. */
function polygonShp(rings: [number, number][][]): ArrayBuffer {
  const contents = rings.map((ring) => 4 + 32 + 4 + 4 + 4 + ring.length * 16);
  const { view, buffer } = header(5, 100 + contents.reduce((sum, size) => sum + 8 + size, 0));
  let offset = 100;
  rings.forEach((ring, index) => {
    const size = contents[index];
    view.setInt32(offset, index + 1, false);
    view.setInt32(offset + 4, size / 2, false);
    const start = offset + 8;
    view.setInt32(start, 5, true);
    view.setInt32(start + 36, 1, true);
    view.setInt32(start + 40, ring.length, true);
    view.setInt32(start + 44, 0, true);
    ring.forEach(([x, y], point) => {
      view.setFloat64(start + 48 + point * 16, x, true);
      view.setFloat64(start + 48 + point * 16 + 8, y, true);
    });
    offset = start + size;
  });
  return buffer;
}

/** Polyline records share the polygon parts/points layout, without closing rings. */
function polylineShp(parts: [number, number][][]): ArrayBuffer {
  const pointCount = parts.reduce((sum, part) => sum + part.length, 0);
  const size = 4 + 32 + 4 + 4 + parts.length * 4 + pointCount * 16;
  const { view, buffer } = header(3, 100 + 8 + size);
  view.setInt32(100, 1, false);
  view.setInt32(104, size / 2, false);
  const start = 108;
  view.setInt32(start, 3, true);
  view.setInt32(start + 36, parts.length, true);
  view.setInt32(start + 40, pointCount, true);
  let cursor = start + 44;
  let running = 0;
  for (const part of parts) {
    view.setInt32(cursor, running, true);
    cursor += 4;
    running += part.length;
  }
  for (const [x, y] of parts.flat()) {
    view.setFloat64(cursor, x, true);
    view.setFloat64(cursor + 8, y, true);
    cursor += 16;
  }
  return buffer;
}

function dbf(
  fields: { name: string; type: string; length: number; decimals?: number }[],
  records: string[][]
): ArrayBuffer {
  const headerLength = 32 + fields.length * 32 + 1;
  const recordLength = 1 + fields.reduce((sum, field) => sum + field.length, 0);
  const buffer = new ArrayBuffer(headerLength + records.length * recordLength + 1);
  const view = new DataView(buffer);
  view.setUint32(4, records.length, true);
  view.setUint16(8, headerLength, true);
  view.setUint16(10, recordLength, true);
  fields.forEach((field, index) => {
    const at = 32 + index * 32;
    for (let i = 0; i < field.name.length; i++) view.setUint8(at + i, field.name.charCodeAt(i));
    view.setUint8(at + 11, field.type.charCodeAt(0));
    view.setUint8(at + 16, field.length);
    view.setUint8(at + 17, field.decimals ?? 0);
  });
  view.setUint8(headerLength - 1, 0x0d);
  records.forEach((record, row) => {
    const base = headerLength + row * recordLength;
    view.setUint8(base, 0x20);
    let cursor = base + 1;
    record.forEach((value, column) => {
      const field = fields[column];
      const text = value.padEnd(field.length, ' ');
      for (let i = 0; i < field.length; i++) view.setUint8(cursor + i, text.charCodeAt(i));
      cursor += field.length;
    });
  });
  return buffer;
}

const square: [number, number][] = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];

describe('shapefile reader', () => {
  it('turns point shapes into a dataset with latitude, longitude and attributes', () => {
    const result = parseShapefile({
      name: 'Sensors',
      shp: pointShp([[-74.01, 40.71], [-71.06, 42.36]]),
      dbf: dbf(
        [
          { name: 'NAME', type: 'C', length: 12 },
          { name: 'VALUE', type: 'N', length: 10, decimals: 2 },
        ],
        [
          ['Alpha', '12.5'],
          ['Beta', '7'],
        ]
      ),
    });
    if (!('dataset' in result)) throw new Error('expected a dataset');
    expect(result.dataset.name).toBe('Sensors points');
    expect(result.dataset.columns.map((column) => column.name)).toEqual([
      'Latitude',
      'Longitude',
      'NAME',
      'VALUE',
    ]);
    expect(result.dataset.columns.find((column) => column.name === 'VALUE')?.type).toBe('number');
    expect(result.dataset.rows).toHaveLength(2);
    expect(result.dataset.rows[0]).toMatchObject({
      Latitude: 40.71,
      Longitude: -74.01,
      NAME: 'Alpha',
      VALUE: 12.5,
    });
    expect(result.dataset.rows[0].__id).toBe(0);
  });

  it('turns polygon shapes into a map layer named from the attribute table', () => {
    const result = parseShapefile({
      name: 'Zones',
      shp: polygonShp([square]),
      dbf: dbf([{ name: 'NAME', type: 'C', length: 10 }], [['North']]),
    });
    if (!('layer' in result)) throw new Error('expected a layer');
    expect(result.layer.name).toBe('Zones');
    expect(result.layer.source).toBe('ESRI Shapefile');
    expect(result.layer.features).toHaveLength(1);
    const feature = result.layer.features[0];
    expect(feature.geometry.type).toBe('Polygon');
    expect(feature.properties.name).toBe('North');
    if (feature.geometry.type !== 'Polygon') throw new Error('expected a polygon');
    expect(feature.geometry.coordinates).toHaveLength(1);
    expect(feature.geometry.coordinates[0]).toHaveLength(5);
    expect(feature.geometry.coordinates[0][2]).toEqual([1, 1]);
  });

  it('names every shape and keeps one feature per record', () => {
    const result = parseShapefile({
      name: 'Zones',
      shp: polygonShp([square, [[2, 2], [2, 3], [3, 3], [3, 2], [2, 2]]]),
      dbf: dbf([{ name: 'CODE', type: 'C', length: 8 }], [['A-01'], ['B-02']]),
    });
    if (!('layer' in result)) throw new Error('expected a layer');
    expect(result.layer.features).toHaveLength(2);
    expect(result.layer.features.map((feature) => feature.properties.name)).toEqual(['A-01', 'B-02']);
  });

  it('accepts WGS84 projections and names the unsupported one', () => {
    expect(projectionError('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]')).toBeNull();
    expect(projectionError('GEOGCS["GCS_North_American_1983"]')).toContain('GCS_North_American_1983');
    expect(() =>
      parseShapefile({
        name: 'Zones',
        shp: polygonShp([square]),
        prj: 'PROJCS["NAD_1983_UTM_Zone_18N",GEOGCS["GCS_North_American_1983"]]',
      })
    ).toThrow(/not WGS84/);
  });

  it('turns polyline shapes into line features with attribute names', () => {
    const single = parseShapefile({
      name: 'Pipelines',
      shp: polylineShp([[[-84.39, 33.75], [-82, 36], [-78, 38]]]),
      dbf: dbf([{ name: 'NAME', type: 'C', length: 16 }], [['Eastern trunk']]),
    });
    if (!('layer' in single)) throw new Error('expected a layer');
    expect(single.layer.features).toHaveLength(1);
    const feature = single.layer.features[0];
    expect(feature.properties.name).toBe('Eastern trunk');
    expect(feature.geometry.type).toBe('LineString');
    if (feature.geometry.type !== 'LineString') throw new Error('expected a line');
    expect(feature.geometry.coordinates).toEqual([[-84.39, 33.75], [-82, 36], [-78, 38]]);

    const multi = parseShapefile({
      name: 'Pipelines',
      shp: polylineShp([
        [[0, 0], [0, 1]],
        [[2, 2], [2, 3], [2, 4]],
      ]),
      dbf: dbf([{ name: 'NAME', type: 'C', length: 10 }], [['Two parts']]),
    });
    if (!('layer' in multi)) throw new Error('expected a layer');
    expect(multi.layer.features[0].geometry.type).toBe('MultiLineString');
    if (multi.layer.features[0].geometry.type !== 'MultiLineString') throw new Error('expected a multi line');
    expect(multi.layer.features[0].geometry.coordinates).toHaveLength(2);
    expect(multi.layer.features[0].geometry.coordinates[1]).toHaveLength(3);
  });

  it('skips null shapes and refuses empty, truncated and foreign files', () => {
    const empty = header(1, 108);
    empty.view.setInt32(100, 1, false);
    empty.view.setInt32(104, 0, false);
    expect(() => parseShapefile({ name: 'Empty', shp: empty.buffer })).toThrow(/No points found/);
    expect(() => parseShapefile({ name: 'Lines', shp: header(3, 100).buffer })).toThrow(/No polylines/);
    expect(() => parseShapefile({ name: 'Short', shp: new ArrayBuffer(40) })).toThrow(/truncated/);
    expect(() => parseShapefile({ name: 'Other', shp: new ArrayBuffer(120) })).toThrow(/file code/);
  });
});

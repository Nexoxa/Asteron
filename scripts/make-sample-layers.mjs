// Builds the shapefile fixture the desktop smoke test imports through the menu:
// three WGS84 polygons with an attribute table and a .prj sidecar.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const regions = [
  { name: 'Pacific', region: 'West', ring: [[-124, 48], [-120, 48], [-120, 42], [-124, 42], [-124, 48]] },
  { name: 'Atlantic', region: 'East', ring: [[-76, 42], [-70, 42], [-70, 36], [-76, 36], [-76, 42]] },
  { name: 'Gulf', region: 'South', ring: [[-96, 30], [-88, 30], [-88, 24], [-96, 24], [-96, 30]] },
];

function buildShp() {
  const contents = regions.map(({ ring }) => 4 + 32 + 4 + 4 + 4 + ring.length * 16);
  const buffer = Buffer.alloc(100 + contents.reduce((sum, size) => sum + 8 + size, 0));
  buffer.writeInt32BE(9994, 0);
  buffer.writeInt32BE(buffer.length / 2, 24);
  buffer.writeInt32LE(1000, 28);
  buffer.writeInt32LE(5, 32);
  let offset = 100;
  regions.forEach(({ ring }, index) => {
    const content = contents[index];
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    buffer.writeInt32BE(index + 1, offset);
    buffer.writeInt32BE(content / 2, offset + 4);
    const start = offset + 8;
    buffer.writeInt32LE(5, start);
    buffer.writeDoubleLE(Math.min(...xs), start + 4);
    buffer.writeDoubleLE(Math.min(...ys), start + 12);
    buffer.writeDoubleLE(Math.max(...xs), start + 20);
    buffer.writeDoubleLE(Math.max(...ys), start + 28);
    buffer.writeInt32LE(1, start + 36);
    buffer.writeInt32LE(ring.length, start + 40);
    buffer.writeInt32LE(0, start + 44);
    ring.forEach(([x, y], point) => {
      buffer.writeDoubleLE(x, start + 48 + point * 16);
      buffer.writeDoubleLE(y, start + 48 + point * 16 + 8);
    });
    offset = start + content;
  });
  return buffer;
}

function buildDbf() {
  const fields = [
    { name: 'NAME', type: 'C', length: 12 },
    { name: 'REGION', type: 'C', length: 10 },
  ];
  const headerLength = 32 + fields.length * 32 + 1;
  const recordLength = 1 + fields.reduce((sum, field) => sum + field.length, 0);
  const buffer = Buffer.alloc(headerLength + regions.length * recordLength + 1);
  buffer.writeUInt32LE(regions.length, 4);
  buffer.writeUInt16LE(headerLength, 8);
  buffer.writeUInt16LE(recordLength, 10);
  fields.forEach((field, index) => {
    const at = 32 + index * 32;
    buffer.write(field.name, at, 'ascii');
    buffer.writeUInt8(field.type.charCodeAt(0), at + 11);
    buffer.writeUInt8(field.length, at + 16);
  });
  buffer.writeUInt8(0x0d, headerLength - 1);
  regions.forEach((row, index) => {
    const base = headerLength + index * recordLength;
    buffer.writeUInt8(0x20, base);
    buffer.write(row.name.padEnd(12, ' '), base + 1, 'ascii');
    buffer.write(row.region.padEnd(10, ' '), base + 13, 'ascii');
  });
  return buffer;
}

const PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

const directory = join(process.cwd(), 'samples');
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, 'coastal-zones.shp'), buildShp());
writeFileSync(join(directory, 'coastal-zones.dbf'), buildDbf());
writeFileSync(join(directory, 'coastal-zones.prj'), `${PRJ}\n`, 'utf8');
console.log('samples/coastal-zones.{shp,dbf,prj} written');

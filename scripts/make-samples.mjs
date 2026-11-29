/**
 * Builds the two sample .asteron analyses used to demonstrate the dashboard patterns
 * from the reference screenshots. Data is synthetic and deterministic.
 *
 *   node scripts/make-samples.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'samples');
mkdirSync(outDir, { recursive: true });

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const between = (rnd, lo, hi) => lo + rnd() * (hi - lo);
const logBetween = (rnd, lo, hi) => Math.exp(between(rnd, Math.log(lo), Math.log(hi)));
const iso = (date) => date.toISOString().slice(0, 10);
const day = 86400000;

/* ------------------------------------------------------------------ */
/* Marcellus production                                               */
/* ------------------------------------------------------------------ */

const PLACES = [
  { county: 'Greene', state: 'PA', lat: 39.86, lon: -80.22 },
  { county: 'Washington', state: 'PA', lat: 40.19, lon: -80.25 },
  { county: 'Susquehanna', state: 'PA', lat: 41.94, lon: -75.6 },
  { county: 'Bradford', state: 'PA', lat: 41.79, lon: -76.5 },
  { county: 'Tioga', state: 'PA', lat: 41.77, lon: -77.3 },
  { county: 'Lycoming', state: 'PA', lat: 41.34, lon: -77.06 },
  { county: 'Clearfield', state: 'PA', lat: 41.04, lon: -78.44 },
  { county: 'Butler', state: 'PA', lat: 40.86, lon: -79.9 },
  { county: 'Marshall', state: 'WV', lat: 39.9, lon: -80.74 },
  { county: 'Doddridge', state: 'WV', lat: 39.27, lon: -80.7 },
  { county: 'Belmont', state: 'OH', lat: 40.02, lon: -80.99 },
  { county: 'Harrison', state: 'OH', lat: 40.29, lon: -81.09 },
];

const OPERATORS = [
  ['EQT Production', 'Appalachian Major'],
  ['Chesapeake Energy', 'Appalachian Major'],
  ['Range Resources', 'Appalachian Major'],
  ['Antero Resources', 'Appalachian Major'],
  ['CNX Resources', 'Appalachian Major'],
  ['Seneca Resources', 'Appalachian Major'],
  ['Southwestern Energy', 'Appalachian Major'],
  ['Gulfport Energy', 'Independent'],
  ['Ascent Resources', 'Independent'],
  ['Diversified Energy', 'Independent'],
  ['Tug Hill Operating', 'Independent'],
  ['HG Energy', 'Independent'],
  ['Mountaineer Midstream', 'Midstream'],
  ['Appalachia Gathering', 'Midstream'],
];

const FORMATIONS = [
  { name: 'Marcellus', weight: 46, gas: [420000, 3100000] },
  { name: 'Upper Devonian', weight: 15, gas: [90000, 780000] },
  { name: 'Utica', weight: 14, gas: [250000, 2400000] },
  { name: 'Oriskany Sandstone', weight: 9, gas: [60000, 520000] },
  { name: 'Bradford Group', weight: 8, gas: [30000, 260000] },
  { name: 'Trenton Group', weight: 5, gas: [12000, 180000] },
  { name: 'Pottsville', weight: 3, gas: [18000, 240000] },
];

function weightedFormation(rnd) {
  const total = FORMATIONS.reduce((a, f) => a + f.weight, 0);
  let r = rnd() * total;
  for (const f of FORMATIONS) {
    r -= f.weight;
    if (r <= 0) return f;
  }
  return FORMATIONS[0];
}

function marcellus() {
  const rnd = mulberry32(778812);
  const rows = [];
  const start = Date.UTC(2005, 0, 1);
  const end = Date.UTC(2024, 11, 31);
  for (let i = 0; i < 900; i++) {
    const place = pick(rnd, PLACES);
    const formation = weightedFormation(rnd);
    const [operator, group] = pick(rnd, OPERATORS);
    const permits = Math.max(1, Math.round(logBetween(rnd, 1, 14)));
    const permitDate = new Date(start + Math.floor(rnd() * (end - start)));
    const spudDate = new Date(permitDate.getTime() + Math.floor(between(rnd, 20, 420)) * day);
    const status = rnd() < 0.78 ? 'Producing' : rnd() < 0.55 ? 'Completed' : 'Permitted';
    const gas = status === 'Permitted' ? 0 : Math.round(logBetween(rnd, formation.gas[0], formation.gas[1]));
    const oil = status === 'Producing' ? Math.round(logBetween(rnd, 40, 12800)) : 0;
    const water = status === 'Permitted' ? 0 : Math.round(logBetween(rnd, 900, 42000));
    const lat = round(place.lat + between(rnd, -0.18, 0.18), 4);
    const lon = round(place.lon + between(rnd, -0.2, 0.2), 4);
    rows.push({
      __id: i,
      Well: `${place.state}-${place.county.slice(0, 3).toUpperCase()}-${String(1000 + i)}H`,
      Operator: operator,
      'Operator Group': group,
      Formation: formation.name,
      County: place.county,
      State: place.state,
      Basin: 'Appalachian',
      Status: status,
      'Permit Date': iso(permitDate),
      'Spud Date': iso(spudDate),
      'Permit Count': permits,
      'Gas MCF': gas,
      'Oil bbl': oil,
      'Water bbl': water,
      Latitude: lat,
      Longitude: lon,
    });
  }
  const columns = [
    { name: 'Well', type: 'string' },
    { name: 'Operator', type: 'string' },
    { name: 'Operator Group', type: 'string' },
    { name: 'Formation', type: 'string' },
    { name: 'County', type: 'string' },
    { name: 'State', type: 'string' },
    { name: 'Basin', type: 'string' },
    { name: 'Status', type: 'string' },
    { name: 'Permit Date', type: 'date' },
    { name: 'Spud Date', type: 'date' },
    { name: 'Permit Count', type: 'number' },
    { name: 'Gas MCF', type: 'number' },
    { name: 'Oil bbl', type: 'number' },
    { name: 'Water bbl', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Marcellus Production', columns, rows };
}

/* ------------------------------------------------------------------ */
/* Victoria housing                                                   */
/* ------------------------------------------------------------------ */

const SUBURBS = [
  { name: 'Melbourne', postcode: 3000, lat: -37.8136, lon: 144.9631, distance: 0.4, council: 'Melbourne', region: 'Inner', base: 780000 },
  { name: 'South Yarra', postcode: 3141, lat: -37.8385, lon: 144.9945, distance: 4.1, council: 'Stonnington', region: 'Inner', base: 1240000 },
  { name: 'Richmond', postcode: 3121, lat: -37.8184, lon: 145.0025, distance: 3.6, council: 'Yarra', region: 'Inner', base: 950000 },
  { name: 'Carlton', postcode: 3053, lat: -37.8001, lon: 144.9674, distance: 2.4, council: 'Melbourne', region: 'Inner', base: 880000 },
  { name: 'Docklands', postcode: 3008, lat: -37.8148, lon: 144.946, distance: 2.2, council: 'Melbourne', region: 'Inner', base: 760000 },
  { name: 'St Kilda', postcode: 3182, lat: -37.8676, lon: 144.9808, distance: 6.1, council: 'Port Phillip', region: 'Inner', base: 890000 },
  { name: 'Brunswick', postcode: 3056, lat: -37.7666, lon: 144.9601, distance: 5.4, council: 'Moreland', region: 'Northern', base: 820000 },
  { name: 'Northcote', postcode: 3070, lat: -37.7693, lon: 145.0006, distance: 6.4, council: 'Darebin', region: 'Northern', base: 830000 },
  { name: 'Preston', postcode: 3072, lat: -37.7415, lon: 145.0082, distance: 9.2, council: 'Darebin', region: 'Northern', base: 730000 },
  { name: 'Reservoir', postcode: 3073, lat: -37.7167, lon: 145.0061, distance: 11.4, council: 'Darebin', region: 'Northern', base: 680000 },
  { name: 'Footscray', postcode: 3011, lat: -37.8016, lon: 144.8992, distance: 6.4, council: 'Maribyrnong', region: 'Western', base: 700000 },
  { name: 'Sunshine', postcode: 3020, lat: -37.7872, lon: 144.8329, distance: 12.1, council: 'Brimbank', region: 'Western', base: 560000 },
  { name: 'Werribee', postcode: 3030, lat: -37.8995, lon: 144.6606, distance: 28.6, council: 'Wyndham', region: 'Western', base: 470000 },
  { name: 'Hawthorn', postcode: 3122, lat: -37.8226, lon: 145.0367, distance: 6.2, council: 'Boroondara', region: 'Eastern', base: 1220000 },
  { name: 'Kew', postcode: 3101, lat: -37.8062, lon: 145.0309, distance: 6.0, council: 'Boroondara', region: 'Eastern', base: 1310000 },
  { name: 'Box Hill', postcode: 3128, lat: -37.8193, lon: 145.1224, distance: 14.6, council: 'Whitehorse', region: 'Eastern', base: 760000 },
  { name: 'Ringwood', postcode: 3134, lat: -37.8153, lon: 145.2294, distance: 23.0, council: 'Maroondah', region: 'Eastern', base: 640000 },
  { name: 'Toorak', postcode: 3142, lat: -37.8411, lon: 145.0144, distance: 5.2, council: 'Stonnington', region: 'South-Eastern', base: 2200000 },
  { name: 'Brighton', postcode: 3186, lat: -37.9056, lon: 144.9932, distance: 11.3, council: 'Bayside', region: 'South-Eastern', base: 1850000 },
  { name: 'Caulfield', postcode: 3162, lat: -37.8789, lon: 145.0227, distance: 10.2, council: 'Glen Eira', region: 'South-Eastern', base: 1150000 },
  { name: 'Clayton', postcode: 3168, lat: -37.9159, lon: 145.1229, distance: 18.9, council: 'Monash', region: 'South-Eastern', base: 720000 },
  { name: 'Dandenong', postcode: 3175, lat: -37.9872, lon: 145.2149, distance: 30.6, council: 'Greater Dandenong', region: 'South-Eastern', base: 480000 },
  { name: 'Frankston', postcode: 3199, lat: -38.1446, lon: 145.1226, distance: 41.7, council: 'Frankston', region: 'South-Eastern', base: 500000 },
];

const TYPES = [
  { name: 'House', factor: 1.18, weight: 0.48 },
  { name: 'Townhouse', factor: 0.92, weight: 0.22 },
  { name: 'Unit', factor: 0.68, weight: 0.3 },
];

function pickType(rnd) {
  let r = rnd();
  for (const t of TYPES) {
    r -= t.weight;
    if (r <= 0) return t;
  }
  return TYPES[0];
}

function victoria() {
  const rnd = mulberry32(20162018);
  const rows = [];
  const start = Date.UTC(2016, 0, 1);
  const end = Date.UTC(2018, 11, 31);
  const methods = ['Sold at auction', 'Private treaty', 'Property sold prior', 'Sold after auction'];
  const sellers = ['Biggin', 'Jellis Craig', 'Ray White', 'Hocking Stuart', 'Marshall White', 'Nelson Alexander', 'Barry Plant', 'Woodards'];
  for (let i = 0; i < 1200; i++) {
    const suburb = pick(rnd, SUBURBS);
    const type = pickType(rnd);
    const rooms = Math.max(1, Math.min(6, Math.round(between(rnd, 1, 5.4))));
    const price = Math.round(
      (suburb.base * type.factor * (0.72 + rooms * 0.14) * between(rnd, 0.78, 1.28) * (1 - suburb.distance * 0.0018)) / 1000
    ) * 1000;
    const date = new Date(start + Math.floor(rnd() * (end - start)));
    const land = type.name === 'Unit' ? Math.round(between(rnd, 0, 220)) : Math.round(between(rnd, 120, 960));
    const building = type.name === 'Unit' ? Math.round(between(rnd, 42, 130)) : Math.round(between(rnd, 90, 340));
    rows.push({
      __id: i,
      Suburb: suburb.name,
      Address: `${Math.round(between(rnd, 1, 240))} ${pick(rnd, ['Bourke', 'Chapel', 'Glenferrie', 'Bridge', 'Victoria', 'High', 'Station', 'Beach', 'Church', 'Swan'])} Street`,
      Rooms: rooms,
      Type: type.name,
      Price: Math.max(180000, price),
      Method: pick(rnd, methods),
      Seller: pick(rnd, sellers),
      Date: iso(date),
      Postcode: suburb.postcode,
      Bedroom2: Math.max(1, rooms - (rnd() < 0.3 ? 1 : 0)),
      Bathroom: Math.max(1, Math.min(3, Math.round(between(rnd, 1, 2.4)))),
      Landsize: land,
      BuildingArea: building,
      YearBuilt: Math.round(between(rnd, 1905, 2018)),
      CouncilArea: suburb.council,
      Regionname: suburb.region,
      Distance: round(suburb.distance + between(rnd, -0.6, 0.6), 1),
      Latitude: round(suburb.lat + between(rnd, -0.012, 0.012), 5),
      Longitude: round(suburb.lon + between(rnd, -0.016, 0.016), 5),
    });
  }
  const columns = [
    { name: 'Suburb', type: 'string' },
    { name: 'Address', type: 'string' },
    { name: 'Rooms', type: 'number' },
    { name: 'Type', type: 'string' },
    { name: 'Price', type: 'number' },
    { name: 'Method', type: 'string' },
    { name: 'Seller', type: 'string' },
    { name: 'Date', type: 'date' },
    { name: 'Postcode', type: 'number' },
    { name: 'Bedroom2', type: 'number' },
    { name: 'Bathroom', type: 'number' },
    { name: 'Landsize', type: 'number' },
    { name: 'BuildingArea', type: 'number' },
    { name: 'YearBuilt', type: 'number' },
    { name: 'CouncilArea', type: 'string' },
    { name: 'Regionname', type: 'string' },
    { name: 'Distance', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Victoria Housing', columns, rows };
}

/* ------------------------------------------------------------------ */
/* Victoria region polygons (convex hulls of the synthetic sales)      */
/* ------------------------------------------------------------------ */

function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function regionLayer(dataset) {
  const groups = new Map();
  for (const row of dataset.rows) {
    if (!groups.has(row.Regionname)) groups.set(row.Regionname, []);
    groups.get(row.Regionname).push([row.Longitude, row.Latitude]);
  }
  const features = [];
  for (const [name, points] of groups) {
    const ring = hull(points);
    if (ring.length < 3) continue;
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
    const cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const expanded = ring.map(([x, y]) => [round(cx + (x - cx) * 1.12, 5), round(cy + (y - cy) * 1.12, 5)]);
    expanded.push(expanded[0]);
    features.push({ type: 'Feature', properties: { name }, geometry: { type: 'Polygon', coordinates: [expanded] } });
  }
  return { name: 'Melbourne regions', features };
}

/* ------------------------------------------------------------------ */
/* analysis payloads                                                  */
/* ------------------------------------------------------------------ */

let vizSeq = 0;
function viz(spec) {
  return { id: `viz-${++vizSeq}`, agg: 'sum', width: 6, height: 300, ...spec };
}
let pageSeq = 0;
function page(title, text, vizzes) {
  return { id: `page-${++pageSeq}`, title, text, vizzes };
}

function defaultFilters(dataset) {
  const filters = {};
  for (const col of dataset.columns) {
    const values = dataset.rows.map((row) => row[col.name]);
    if (col.type === 'number') {
      const nums = values.map(Number).filter(Number.isFinite);
      filters[col.name] = { kind: 'range', min: Math.min(...nums), max: Math.max(...nums) };
    } else if (col.type === 'date') {
      const dates = values.map((value) => String(value ?? '').slice(0, 10)).filter(Boolean).sort();
      filters[col.name] = { kind: 'date', from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' };
    } else {
      const unique = Array.from(new Set(values.map(String)));
      if (unique.length <= 200) filters[col.name] = { kind: 'values', values: unique.sort() };
    }
  }
  return filters;
}

function marcellusPages() {
  vizSeq = 0;
  pageSeq = 0;
  return [
    page(
      'Field Operations',
      'Appalachian production overview · synthetic sample\n\nWells are shaded by density in the left map and sized by gas rate in the right map. Mark a cluster to read permits, formation totals and operating companies on the same page.',
      [
        viz({ type: 'map', title: 'Producing Wells', x: 'Latitude', y: 'Longitude', mapMode: 'heat', width: 6, height: 330 }),
        viz({ type: 'map', title: 'Gas Quantity (MCF)', x: 'Latitude', y: 'Longitude', colorBy: 'Status', sizeBy: 'Gas MCF', agg: 'sum', width: 6, height: 330 }),
        viz({ type: 'line', title: 'Permits by Year', x: 'Permit Date', y: 'Permit Count', agg: 'sum', width: 4, height: 270 }),
        viz({ type: 'summarytable', title: 'Formation', x: 'Formation', y: 'Gas MCF', agg: 'sum', width: 3, height: 270 }),
        viz({ type: 'treemap', title: 'Production by Operating Company', x: 'Operator', y: 'Gas MCF', colorBy: 'Operator Group', agg: 'sum', width: 5, height: 270 }),
        viz({ type: 'table', title: 'Well Detail', width: 12, height: 300 }),
      ]
    ),
    page(
      'Formation Detail',
      'Formation economics. Value labels make the ranking readable without a tooltip; the box plot shows the spread inside each formation.',
      [
        viz({ type: 'bar', title: 'Gas by formation', x: 'Formation', y: 'Gas MCF', agg: 'sum', showLabels: true, width: 6, height: 300 }),
        viz({ type: 'box', title: 'Gas rate distribution', x: 'Formation', y: 'Gas MCF', width: 6, height: 300 }),
        viz({ type: 'crosstable', title: 'Formation × operator group', x: 'Formation', y: 'Gas MCF', colorBy: 'Operator Group', agg: 'sum', width: 12, height: 300 }),
      ]
    ),
  ];
}

function victoriaPages() {
  vizSeq = 0;
  pageSeq = 0;
  return [
    page(
      'Market Overview',
      'Melbourne housing market · synthetic sample\n\nPrice is a continuous color scale on both the map and the scatter, so the same blue-to-crimson shading means the same price band in every visual. The map layer outlines the five synthetic sales regions.',
      [
        viz({ type: 'line', title: 'Price Evolution', x: 'Date', y: 'Price', colorBy: 'Type', agg: 'avg', width: 6, height: 280 }),
        viz({ type: 'bar', title: 'Price per Type', x: 'Type', y: 'Price', agg: 'avg', showLabels: true, width: 6, height: 280 }),
        viz({ type: 'scatter', title: 'Price vs. Distance to City Center', x: 'Distance', y: 'Price', colorBy: 'Price', width: 5, height: 380 }),
        viz({ type: 'map', title: 'Sales Map', x: 'Latitude', y: 'Longitude', colorBy: 'Price', width: 7, height: 380 }),
        viz({ type: 'table', title: 'Sales', width: 12, height: 330 }),
      ]
    ),
    page(
      'Suburb Detail',
      'Suburb and property-type rollups. Select a region in the cross table to filter the treemap and table.',
      [
        viz({ type: 'treemap', title: 'Sales by suburb and type', x: 'Suburb', y: 'Price', colorBy: 'Type', agg: 'sum', width: 7, height: 330 }),
        viz({ type: 'crosstable', title: 'Region × type', x: 'Regionname', y: 'Price', colorBy: 'Type', agg: 'avg', width: 5, height: 330 }),
        viz({ type: 'bar', title: 'Median price by region', x: 'Regionname', y: 'Price', agg: 'median', showLabels: true, width: 6, height: 280 }),
        viz({ type: 'map', title: 'Price density', x: 'Latitude', y: 'Longitude', mapMode: 'heat', width: 6, height: 280 }),
        viz({ type: 'table', title: 'Sales detail', width: 12, height: 300 }),
      ]
    ),
  ];
}

function payload(dataset, pages, mapLayer = null) {
  return {
    app: 'asteron',
    version: 4,
    savedAt: new Date().toISOString(),
    dataset,
    pages,
    filters: defaultFilters(dataset),
    mapLayer,
    bookmarks: [],
  };
}

const marcellusData = marcellus();
const victoriaData = victoria();

writeFileSync(join(outDir, 'marcellus-production.asteron'), JSON.stringify(payload(marcellusData, marcellusPages()), null, 2));
writeFileSync(join(outDir, 'victoria-housing.asteron'), JSON.stringify(payload(victoriaData, victoriaPages(), regionLayer(victoriaData)), null, 2));

console.log(`samples/marcellus-production.asteron  ${marcellusData.rows.length} rows`);
console.log(`samples/victoria-housing.asteron      ${victoriaData.rows.length} rows`);

import type { Column, Dataset, Filter, FilterMap, Page, Row, VizSpec } from './types';
import { extent } from './scale';
import { computeFormula } from './formula';

/* ------------------------------------------------------------------ */
/* deterministic pseudo-random helpers                                 */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pick = <T,>(rnd: () => number, arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const between = (rnd: () => number, lo: number, hi: number) => lo + rnd() * (hi - lo);
const logBetween = (rnd: () => number, lo: number, hi: number) => Math.exp(between(rnd, Math.log(lo), Math.log(hi)));
const iso = (d: Date) => d.toISOString().slice(0, 10);

/* ------------------------------------------------------------------ */
/* retail                                                              */
/* ------------------------------------------------------------------ */

type City = { city: string; state: string; region: string; lat: number; lon: number };

const CITIES: City[] = [
  { city: 'New York', state: 'NY', region: 'East', lat: 40.71, lon: -74.01 },
  { city: 'Boston', state: 'MA', region: 'East', lat: 42.36, lon: -71.06 },
  { city: 'Philadelphia', state: 'PA', region: 'East', lat: 39.95, lon: -75.17 },
  { city: 'Atlanta', state: 'GA', region: 'East', lat: 33.75, lon: -84.39 },
  { city: 'Miami', state: 'FL', region: 'East', lat: 25.76, lon: -80.19 },
  { city: 'Chicago', state: 'IL', region: 'Central', lat: 41.88, lon: -87.63 },
  { city: 'Dallas', state: 'TX', region: 'Central', lat: 32.78, lon: -96.8 },
  { city: 'Houston', state: 'TX', region: 'Central', lat: 29.76, lon: -95.37 },
  { city: 'Minneapolis', state: 'MN', region: 'Central', lat: 44.98, lon: -93.27 },
  { city: 'Denver', state: 'CO', region: 'West', lat: 39.74, lon: -104.99 },
  { city: 'Phoenix', state: 'AZ', region: 'West', lat: 33.45, lon: -112.07 },
  { city: 'Los Angeles', state: 'CA', region: 'West', lat: 34.05, lon: -118.24 },
  { city: 'San Francisco', state: 'CA', region: 'West', lat: 37.77, lon: -122.42 },
  { city: 'Seattle', state: 'WA', region: 'West', lat: 47.61, lon: -122.33 },
];

type Product = { category: string; sub: string; name: string; lo: number; hi: number; margin: number };

const PRODUCTS: Product[] = [
  { category: 'Technology', sub: 'Laptops', name: 'Aero Laptop 14"', lo: 780, hi: 1420, margin: 0.17 },
  { category: 'Technology', sub: 'Laptops', name: 'Vertex Laptop 16"', lo: 1180, hi: 2260, margin: 0.15 },
  { category: 'Technology', sub: 'Phones', name: 'Lumen X', lo: 540, hi: 960, margin: 0.19 },
  { category: 'Technology', sub: 'Phones', name: 'Lumen Mini', lo: 320, hi: 620, margin: 0.21 },
  { category: 'Technology', sub: 'Accessories', name: 'Dock Pro 180', lo: 96, hi: 210, margin: 0.33 },
  { category: 'Technology', sub: 'Accessories', name: 'Hub 7-in-1', lo: 38, hi: 88, margin: 0.36 },
  { category: 'Furniture', sub: 'Chairs', name: 'Nimbus Task Chair', lo: 180, hi: 420, margin: 0.08 },
  { category: 'Furniture', sub: 'Chairs', name: 'Nimbus Executive', lo: 480, hi: 980, margin: 0.06 },
  { category: 'Furniture', sub: 'Tables', name: 'Trestle Table 48"', lo: 320, hi: 720, margin: 0.05 },
  { category: 'Furniture', sub: 'Tables', name: 'Trestle Table 60"', lo: 460, hi: 940, margin: 0.04 },
  { category: 'Furniture', sub: 'Storage', name: 'Tower Cabinet', lo: 240, hi: 560, margin: 0.07 },
  { category: 'Office Supplies', sub: 'Paper', name: 'MultiUse A4', lo: 6, hi: 16, margin: 0.28 },
  { category: 'Office Supplies', sub: 'Paper', name: 'Premium 32lb', lo: 11, hi: 26, margin: 0.26 },
  { category: 'Office Supplies', sub: 'Binders', name: 'D-Ring 2"', lo: 4, hi: 12, margin: 0.31 },
  { category: 'Office Supplies', sub: 'Labels', name: 'Address Labels 500', lo: 8, hi: 22, margin: 0.38 },
  { category: 'Office Supplies', sub: 'Labels', name: 'Shipping Labels 200', lo: 12, hi: 30, margin: 0.34 },
];

function retail(): Dataset {
  const rnd = mulberry32(20241126);
  const rows: Row[] = [];
  const start = Date.UTC(2024, 0, 1);
  const end = Date.UTC(2026, 8, 30);
  const segments = ['Consumer', 'Corporate', 'Home Office'];
  const channels = ['Web', 'Retail', 'Partner'];

  for (let i = 0; i < 950; i++) {
    const p = pick(rnd, PRODUCTS);
    const c = pick(rnd, CITIES);
    const segment = pick(rnd, segments);
    const channel = pick(rnd, channels);
    const qty = p.category === 'Office Supplies' ? Math.round(between(rnd, 2, 40)) : Math.round(between(rnd, 1, 9));
    const price = r2(between(rnd, p.lo, p.hi));
    const discount = r2(clamp(p.category === 'Furniture' ? between(rnd, 0, 0.32) : between(rnd, 0, 0.2), 0, 0.45));
    const sales = r2(price * qty * (1 - discount));
    const shipping = r2(sales * (p.category === 'Furniture' ? 0.055 : 0.012) + (channel === 'Partner' ? 12 : 0));
    const profit = r2(sales * (p.margin + between(rnd, -0.05, 0.06)) - shipping * 0.6);
    const date = new Date(start + Math.floor(rnd() * (end - start)));
    rows.push({
      __id: i,
      'Order ID': `ORD-${100000 + i}`,
      'Order Date': iso(date),
      Region: c.region,
      State: c.state,
      City: c.city,
      Category: p.category,
      'Sub-Category': p.sub,
      Product: p.name,
      Segment: segment,
      Channel: channel,
      Quantity: qty,
      'Unit Price': price,
      Discount: discount,
      'List Value': r2(price * qty),
      Sales: sales,
      Profit: profit,
      'Shipping Cost': shipping,
      Latitude: c.lat,
      Longitude: c.lon,
    });
  }

  const columns: Column[] = [
    { name: 'Order ID', type: 'string' },
    { name: 'Order Date', type: 'date' },
    { name: 'Region', type: 'string' },
    { name: 'State', type: 'string' },
    { name: 'City', type: 'string' },
    { name: 'Category', type: 'string' },
    { name: 'Sub-Category', type: 'string' },
    { name: 'Product', type: 'string' },
    { name: 'Segment', type: 'string' },
    { name: 'Channel', type: 'string' },
    { name: 'Quantity', type: 'number' },
    { name: 'Unit Price', type: 'number' },
    { name: 'Discount', type: 'number' },
    { name: 'List Value', type: 'number' },
    { name: 'Sales', type: 'number' },
    { name: 'Profit', type: 'number' },
    { name: 'Shipping Cost', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Retail Sales', columns, rows };
}

/* ------------------------------------------------------------------ */
/* private banking                                                     */
/* ------------------------------------------------------------------ */

function banking(): Dataset {
  const rnd = mulberry32(77021);
  const segments = [
    { name: 'Extreme Trader', lo: 8000, hi: 900000, trades: [60, 620], risk: [7, 10] },
    { name: 'High Value Active Trader', lo: 120000, hi: 2200000, trades: [18, 240], risk: [5, 9] },
    { name: 'Savers', lo: 25000, hi: 2400000, trades: [1, 22], risk: [1, 4] },
    { name: 'Speculator', lo: 6000, hi: 420000, trades: [8, 120], risk: [6, 10] },
    { name: 'Ultra High Net Worth', lo: 1400000, hi: 48000000, trades: [1, 48], risk: [3, 8] },
    { name: 'Wealth Builder', lo: 60000, hi: 3600000, trades: [2, 36], risk: [2, 6] },
  ];
  const branches = ['Boston', 'Chicago', 'Dallas', 'Miami', 'New York', 'San Francisco'];
  const rows: Row[] = [];

  for (let i = 0; i < 820; i++) {
    const seg = pick(rnd, segments);
    const total = Math.round(logBetween(rnd, seg.lo, seg.hi));
    const trades = Math.round(logBetween(rnd, seg.trades[0], seg.trades[1]));
    const risk = Math.round(between(rnd, seg.risk[0], seg.risk[1]));
    const cash = Math.round(total * between(rnd, 0.05, 0.42));
    const portfolio = Math.round(total * between(rnd, 0.4, 0.82));
    const open = new Date(Date.UTC(1994, 0, 1) + Math.floor(rnd() * (Date.UTC(2025, 6, 1) - Date.UTC(1994, 0, 1))));
    const age = Math.round(between(rnd, 24, 84));
    rows.push({
      __id: i,
      'Customer ID': 9200000 + Math.floor(rnd() * 800000),
      'Sales Team': seg.name,
      Branch: pick(rnd, branches),
      'Open Date': iso(open),
      Trades: trades,
      'Total Value': total,
      'Cash Account Value': cash,
      'Portfolio Value': portfolio,
      'Account Transactions': Math.round(trades * between(rnd, 0.4, 4.2)) + 1,
      Age: age,
      'Risk Score': risk,
      'Relationship Years': Math.max(0, 2026 - open.getUTCFullYear()),
    });
  }

  const columns: Column[] = [
    { name: 'Customer ID', type: 'number' },
    { name: 'Sales Team', type: 'string' },
    { name: 'Branch', type: 'string' },
    { name: 'Open Date', type: 'date' },
    { name: 'Trades', type: 'number' },
    { name: 'Total Value', type: 'number' },
    { name: 'Cash Account Value', type: 'number' },
    { name: 'Portfolio Value', type: 'number' },
    { name: 'Account Transactions', type: 'number' },
    { name: 'Age', type: 'number' },
    { name: 'Risk Score', type: 'number' },
    { name: 'Relationship Years', type: 'number' },
  ];
  return { name: 'Private Banking Clients', columns, rows };
}

/* ------------------------------------------------------------------ */
/* life sciences plate assay                                           */
/* ------------------------------------------------------------------ */

function assay(): Dataset {
  const rnd = mulberry32(3117);
  const compounds = [
    { name: 'CPD-1024', emax: 92, ec50: 2.4 },
    { name: 'CPD-1188', emax: 84, ec50: 0.9 },
    { name: 'CPD-2043', emax: 71, ec50: 6.2 },
    { name: 'CPD-2251', emax: 55, ec50: 1.7 },
    { name: 'CPD-3307', emax: 96, ec50: 11.5 },
    { name: 'CPD-3412', emax: 38, ec50: 4.1 },
    { name: 'CPD-4099', emax: 63, ec50: 0.35 },
    { name: 'Vehicle (DMSO)', emax: 4, ec50: 50 },
  ];
  const doses = [0.03, 0.1, 0.3, 1, 3, 10, 30, 100];
  const rows: Row[] = [];
  let id = 0;
  const letters = 'ABCDEFGH'.split('');

  for (let plate = 1; plate <= 4; plate++) {
    for (let ri = 0; ri < 8; ri++) {
      for (let ci = 0; ci < 12; ci++) {
        const compound = ci < 8 ? compounds[ci] : compounds[7];
        const dose = doses[(ri + plate) % doses.length];
        const resp = compound.emax / (1 + Math.pow(compound.ec50 / dose, 1.15));
        const inhibition = clamp(resp + between(rnd, -6, 6), 0, 100);
        const cells = Math.round(between(rnd, 4200, 21500) * (1 - inhibition / 220));
        const well = `${letters[ri]}${String(ci + 1).padStart(2, '0')}`;
        rows.push({
          __id: id++,
          Plate: `P-00${plate}`,
          Well: well,
          Row: letters[ri],
          Column: ci + 1,
          Compound: ci < 8 ? compound.name : 'Reference',
          Concentration: dose,
          'Cell Count': cells,
          Signal: Math.round(12000 + between(rnd, -900, 900) - inhibition * 82),
          'Inhibition %': r2(inhibition),
          'Viability %': r2(clamp(100 - inhibition * between(rnd, 0.75, 1.05), 0, 100)),
          'Z Score': r2(between(rnd, -1.8, 2.6)),
        });
      }
    }
  }

  const columns: Column[] = [
    { name: 'Plate', type: 'string' },
    { name: 'Well', type: 'string' },
    { name: 'Row', type: 'string' },
    { name: 'Column', type: 'number' },
    { name: 'Compound', type: 'string' },
    { name: 'Concentration', type: 'number' },
    { name: 'Cell Count', type: 'number' },
    { name: 'Signal', type: 'number' },
    { name: 'Inhibition %', type: 'number' },
    { name: 'Viability %', type: 'number' },
    { name: 'Z Score', type: 'number' },
  ];
  return { name: 'Plate Assay Run', columns, rows };
}

/* ------------------------------------------------------------------ */
/* brand share (CPG)                                                   */
/* ------------------------------------------------------------------ */

function marketing(): Dataset {
  const rnd = mulberry32(55991);
  const stores = [
    { name: 'Marion Fricker', type: 'Large Retailer', state: 'VA', city: 'Richmond', lat: 37.54, lon: -77.44 },
    { name: 'Agnes Rossellini', type: 'Grocery', state: 'CA', city: 'Fresno', lat: 36.74, lon: -119.79 },
    { name: 'Otto Bondarchuk', type: 'Grocery', state: 'IL', city: 'Peoria', lat: 40.69, lon: -89.59 },
    { name: 'Lee Trintignant', type: 'Other', state: 'MA', city: 'Worcester', lat: 42.26, lon: -71.8 },
    { name: 'Claudia Murray', type: 'Other', state: 'CA', city: 'San Jose', lat: 37.34, lon: -121.89 },
    { name: 'Stephen Hyam', type: 'Grocery', state: 'SC', city: 'Columbia', lat: 34.0, lon: -81.03 },
    { name: 'Gunnar Gwynne', type: 'Large Retailer', state: 'KY', city: 'Louisville', lat: 38.25, lon: -85.76 },
    { name: 'Richard Metzler', type: 'Grocery', state: 'FL', city: 'Orlando', lat: 28.54, lon: -81.38 },
    { name: 'John Schepisi', type: 'Other', state: 'OH', city: 'Columbus', lat: 39.96, lon: -83.0 },
    { name: 'Jane Smith', type: 'Grocery', state: 'NJ', city: 'Newark', lat: 40.74, lon: -74.17 },
    { name: 'Rue Swazye', type: 'Large Retailer', state: 'CA', city: 'Sacramento', lat: 38.58, lon: -121.49 },
    { name: 'Taylor Ford', type: 'Grocery', state: 'IL', city: 'Chicago', lat: 41.88, lon: -87.63 },
  ];
  const brands = [
    { name: 'Dogs', base: -11, growth: -12, price: 42 },
    { name: 'Stars', base: 7, growth: 26, price: 68 },
    { name: 'Question Marks', base: 19, growth: 41, price: 55 },
    { name: 'Cash Cows', base: -2, growth: 6, price: 91 },
  ];
  const months: string[] = [];
  for (let y = 2025; y <= 2026; y++) for (let m = 0; m < 12; m++) months.push(`${y}-${String(m + 1).padStart(2, '0')}-01`);
  const rows: Row[] = [];

  for (let i = 0; i < 720; i++) {
    const s = pick(rnd, stores);
    const b = pick(rnd, brands);
    const month = pick(rnd, months);
    const promotions = Math.round(between(rnd, 1, 22));
    const promoEffect = (promotions - 11) * 0.35;
    const shareChange = r2(b.base + promoEffect + between(rnd, -14, 14));
    const units = Math.round(between(rnd, 220, 5200));
    rows.push({
      __id: i,
      Store: s.name,
      'Store Type': s.type,
      State: s.state,
      City: s.city,
      Brand: b.name,
      Month: month,
      Promotions: promotions,
      'Market Growth': r2(clamp(b.growth + between(rnd, -28, 28), -70, 80)),
      'Share Change': shareChange,
      Units: units,
      Revenue: r2(units * b.price * between(rnd, 0.82, 1.18)),
      'Revenue Goal': r2(units * b.price * 1.15),
      Latitude: s.lat,
      Longitude: s.lon,
    });
  }

  const columns: Column[] = [
    { name: 'Store', type: 'string' },
    { name: 'Store Type', type: 'string' },
    { name: 'State', type: 'string' },
    { name: 'City', type: 'string' },
    { name: 'Brand', type: 'string' },
    { name: 'Month', type: 'date' },
    { name: 'Promotions', type: 'number' },
    { name: 'Market Growth', type: 'number' },
    { name: 'Share Change', type: 'number' },
    { name: 'Units', type: 'number' },
    { name: 'Revenue', type: 'number' },
    { name: 'Revenue Goal', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Brand Share Tracker', columns, rows };
}

/* ------------------------------------------------------------------ */
/* production line (manufacturing)                                     */
/* ------------------------------------------------------------------ */

type Machine = { name: string; line: string; yield: number; downtime: [number, number]; pace: number };

const MACHINES: Machine[] = [
  { name: 'Press 01', line: 'Stamping', yield: 0.982, downtime: [10, 70], pace: 1.0 },
  { name: 'Press 04', line: 'Stamping', yield: 0.951, downtime: [20, 140], pace: 1.12 },
  { name: 'Mill 02', line: 'Machining', yield: 0.974, downtime: [8, 90], pace: 1.2 },
  { name: 'Mill 05', line: 'Machining', yield: 0.966, downtime: [15, 110], pace: 1.06 },
  { name: 'Weld 03', line: 'Assembly', yield: 0.979, downtime: [6, 80], pace: 0.92 },
  { name: 'Weld 07', line: 'Assembly', yield: 0.944, downtime: [30, 165], pace: 1.3 },
];

const PRODUCTION_PRODUCTS = ['Housing A', 'Housing B', 'Bracket C', 'Shaft D'];
const DEFECT_TYPES = ['Dimensional', 'Surface finish', 'Assembly', 'Material', 'Electrical'];
const SHIFTS = ['Day', 'Swing', 'Night'];
const SHIFT_MINUTES = 480;

function production(): Dataset {
  const rnd = mulberry32(66009);
  const rows: Row[] = [];
  const start = Date.UTC(2026, 5, 1);
  const day = 24 * 60 * 60 * 1000;
  const week = 7 * day;

  for (let i = 0; i < 1200; i++) {
    const m = pick(rnd, MACHINES);
    const shift = pick(rnd, SHIFTS);
    const product = pick(rnd, PRODUCTION_PRODUCTS);
    const planned = Math.round(between(rnd, 600, 2400));
    // Night shifts lose more time to changeovers than day shifts.
    const downtime = Math.round(between(rnd, m.downtime[0], m.downtime[1]) * (shift === 'Night' ? 1.25 : 1));
    const availability = Math.max(0.5, (SHIFT_MINUTES - downtime) / SHIFT_MINUTES);
    const performance = clamp(between(rnd, 0.78, 1.02) * (shift === 'Night' ? 0.96 : 1), 0.5, 1.05);
    const actual = Math.max(1, Math.round(planned * performance));
    const qualityRate = clamp(m.yield + between(rnd, -0.012, 0.012), 0.88, 0.998);
    const good = Math.round(actual * qualityRate);
    const defective = actual - good;
    const defectRate = defective / actual;
    const failure = rnd() < clamp(0.025 + downtime / 260 + (shift === 'Night' ? 0.06 : 0), 0.01, 0.55) ? 1 : 0;
    const date = new Date(start + Math.floor(rnd() * 12) * week + Math.floor(rnd() * 7) * day);
    rows.push({
      __id: i,
      'Work Order': `WO-${40000 + i}`,
      Date: iso(date),
      Machine: m.name,
      Line: m.line,
      Shift: shift,
      Product: product,
      'Planned Units': planned,
      'Actual Units': actual,
      'Defective Units': defective,
      'Defect Type': defective > 0 ? pick(rnd, DEFECT_TYPES) : 'None',
      Failure: failure,
      'Downtime Min': downtime,
      'Cycle Time Sec': r2(m.pace * between(rnd, 22, 40) * (shift === 'Night' ? 1.08 : 1)),
      'Yield %': r2(qualityRate * 100),
      'Defect Rate %': r2(defectRate * 100),
      'Efficiency %': r2(performance * 100),
      'Availability %': r2(availability * 100),
      'OEE %': r2(clamp(availability * performance * qualityRate, 0, 1) * 100),
    });
  }

  const columns: Column[] = [
    { name: 'Work Order', type: 'string' },
    { name: 'Date', type: 'date' },
    { name: 'Machine', type: 'string' },
    { name: 'Line', type: 'string' },
    { name: 'Shift', type: 'string' },
    { name: 'Product', type: 'string' },
    { name: 'Planned Units', type: 'number' },
    { name: 'Actual Units', type: 'number' },
    { name: 'Defective Units', type: 'number' },
    { name: 'Defect Type', type: 'string' },
    { name: 'Failure', type: 'number' },
    { name: 'Downtime Min', type: 'number' },
    { name: 'Cycle Time Sec', type: 'number' },
    { name: 'Yield %', type: 'number' },
    { name: 'Defect Rate %', type: 'number' },
    { name: 'Efficiency %', type: 'number' },
    { name: 'Availability %', type: 'number' },
    { name: 'OEE %', type: 'number' },
  ];
  return { name: 'Production Line', columns, rows };
}

/* ------------------------------------------------------------------ */
/* distribution network                                                */
/* ------------------------------------------------------------------ */

function supplyNetwork(): Dataset {
  const rnd = mulberry32(48219);
  const hubs = [
    { city: 'Atlanta', region: 'East', lat: 33.75, lon: -84.39 },
    { city: 'Newark', region: 'East', lat: 40.74, lon: -74.17 },
    { city: 'Chicago', region: 'Central', lat: 41.88, lon: -87.63 },
    { city: 'Dallas', region: 'Central', lat: 32.78, lon: -96.8 },
    { city: 'Kansas City', region: 'Central', lat: 39.1, lon: -94.58 },
    { city: 'Denver', region: 'West', lat: 39.74, lon: -104.99 },
    { city: 'Phoenix', region: 'West', lat: 33.45, lon: -112.07 },
    { city: 'Los Angeles', region: 'West', lat: 34.05, lon: -118.24 },
    { city: 'Seattle', region: 'West', lat: 47.61, lon: -122.33 },
    { city: 'Miami', region: 'East', lat: 25.76, lon: -80.19 },
  ];
  const rows: Row[] = [];
  const asOf = new Date('2026-12-01T00:00:00Z');
  const day = 86_400_000;

  hubs.forEach((hub, index) => {
    rows.push({
      __id: rows.length,
      Asset: `DC-${String(index + 1).padStart(2, '0')} ${hub.city}`,
      'Asset Type': 'Distribution centre',
      Status: index === hubs.length - 1 ? 'Planned' : 'Active',
      Region: hub.region,
      'Last Delivery': iso(new Date(asOf.getTime() - Math.round(between(rnd, 1, 12)) * day)),
      'Weekly Demand': Math.round(between(rnd, 18000, 64000)),
      Latitude: hub.lat,
      Longitude: hub.lon,
    });
  });

  for (let index = 0; index < 108; index++) {
    const hub = hubs[index % hubs.length];
    const spread = index % 9 === 8 ? 7.5 : 1.6;
    const stale = rnd() < 0.22;
    const missing = rnd() < 0.06;
    const ageDays = stale ? Math.round(between(rnd, 32, 210)) : Math.round(between(rnd, 0, 28));
    rows.push({
      __id: rows.length,
      Asset: `ST-${String(index + 1).padStart(3, '0')}`,
      'Asset Type': 'Store',
      Status: stale ? 'Seasonal' : 'Active',
      Region: hub.region,
      'Last Delivery': missing ? '' : iso(new Date(asOf.getTime() - ageDays * day)),
      'Weekly Demand': Math.round(between(rnd, 400, 9000)),
      Latitude: r2(clamp(hub.lat + between(rnd, -spread, spread) * 0.8, -85, 85)),
      Longitude: r2(clamp(hub.lon + between(rnd, -spread, spread), -179, 179)),
    });
  }

  const columns: Column[] = [
    { name: 'Asset', type: 'string' },
    { name: 'Asset Type', type: 'string' },
    { name: 'Status', type: 'string' },
    { name: 'Region', type: 'string' },
    { name: 'Last Delivery', type: 'date' },
    { name: 'Weekly Demand', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Distribution Network', columns, rows };
}

/* ------------------------------------------------------------------ */
/* pump fleet reliability                                             */
/* ------------------------------------------------------------------ */

const RELIABILITY_UNITS = [
  { unit: 'Pump P-101', downtime: 90, criticality: 'High' },
  { unit: 'Pump P-102', downtime: 55, criticality: 'Medium' },
  { unit: 'Pump P-103', downtime: 30, criticality: 'Low' },
  { unit: 'Pump P-104', downtime: 120, criticality: 'High' },
  { unit: 'Pump P-105', downtime: 70, criticality: 'Medium' },
  { unit: 'Pump P-106', downtime: 25, criticality: 'Low' },
  { unit: 'Pump P-107', downtime: 100, criticality: 'High' },
  { unit: 'Pump P-108', downtime: 60, criticality: 'Medium' },
  { unit: 'Pump P-109', downtime: 35, criticality: 'Low' },
  { unit: 'Pump P-110', downtime: 110, criticality: 'High' },
  { unit: 'Pump P-111', downtime: 65, criticality: 'Medium' },
  { unit: 'Pump P-112', downtime: 20, criticality: 'Low' },
];

/** Synthetic pump fleet: ten failure spells per unit plus one right-censored tail. */
function reliabilityFleet(): Dataset {
  const rnd = mulberry32(91827);
  const rows: Row[] = [];
  const day = 86_400_000;
  const SHAPE = 1.8;
  const SCALE = 900;

  RELIABILITY_UNITS.forEach((spec, index) => {
    let clock = Date.UTC(2025, 0, 6 + index * 3);
    for (let event = 0; event < 10; event++) {
      const spell = Math.max(4, Math.round(SCALE * Math.pow(-Math.log(1 - Math.max(1e-6, rnd())), 1 / SHAPE)));
      clock += Math.max(1, Math.round(spell / 16)) * day;
      rows.push({
        __id: rows.length,
        Unit: spec.unit,
        Date: iso(new Date(clock)),
        Failure: 1,
        'Run Hours': spell,
        'Downtime Min': Math.round(spec.downtime * between(rnd, 0.6, 1.7)),
        Criticality: spec.criticality,
      });
    }
    const tail = Math.max(8, Math.round(between(rnd, 120, 700)));
    clock += Math.max(1, Math.round(tail / 16)) * day;
    rows.push({
      __id: rows.length,
      Unit: spec.unit,
      Date: iso(new Date(clock)),
      Failure: 0,
      'Run Hours': tail,
      'Downtime Min': '',
      Criticality: spec.criticality,
    });
  });

  const columns: Column[] = [
    { name: 'Unit', type: 'string' },
    { name: 'Date', type: 'date' },
    { name: 'Failure', type: 'number' },
    { name: 'Run Hours', type: 'number' },
    { name: 'Downtime Min', type: 'number' },
    { name: 'Criticality', type: 'string' },
  ];
  return { name: 'Pump Fleet Reliability', columns, rows };
}

/* ------------------------------------------------------------------ */
/* process line                                                        */
/* ------------------------------------------------------------------ */

/** Synthetic four-machine process line: physical parameters, offsets, drift and spikes. */
function processLine(): Dataset {
  const rnd = mulberry32(77123);
  const rows: Row[] = [];
  const machines = ['Reactor A', 'Reactor B', 'Reactor C', 'Compressor D'];
  const start = Date.UTC(2026, 4, 1);
  const step = 6 * 60 * 60 * 1000;

  machines.forEach((machine, machineIndex) => {
    for (let index = 0; index < 120; index++) {
      const offset = machine === 'Reactor B' ? 6 : 0;
      const drift = machine === 'Reactor C' ? 0.025 * index : 0;
      const spike = machine === 'Reactor B' && (index === 30 || index === 60 || index === 90) ? 18 : 0;
      const temperature = r2(180 + offset + drift + spike + between(rnd, -1.6, 1.6));
      const pressure = r2(6.2 + (machine === 'Compressor D' ? 0.45 : 0) + between(rnd, -0.12, 0.12));
      const flow = r2(120 + (machine === 'Compressor D' && index === 80 ? -28 : 0) + between(rnd, -6, 6));
      const speed = Math.round(1450 + between(rnd, -25, 25));
      const output = Math.max(
        50,
        r2(500 + 1.6 * (temperature - 180) + 22 * (pressure - 6.2) + 0.9 * (flow - 120) + between(rnd, -15, 15))
      );
      rows.push({
        __id: rows.length,
        Date: iso(new Date(start + machineIndex * 3600000 + index * step)),
        Machine: machine,
        Shift: index % 3 === 0 ? 'Day' : index % 3 === 1 ? 'Swing' : 'Night',
        Grade: index % 5 === 0 ? 'B' : 'A',
        'Temperature C': temperature,
        'Pressure Bar': pressure,
        'Flow Rate L/min': flow,
        'Speed RPM': speed,
        'Output kg/h': output,
        'Viscosity cP': r2(320 - 0.7 * (temperature - 180) + between(rnd, -4, 4)),
      });
    }
  });

  const columns: Column[] = [
    { name: 'Date', type: 'date' },
    { name: 'Machine', type: 'string' },
    { name: 'Shift', type: 'string' },
    { name: 'Grade', type: 'string' },
    { name: 'Temperature C', type: 'number' },
    { name: 'Pressure Bar', type: 'number' },
    { name: 'Flow Rate L/min', type: 'number' },
    { name: 'Speed RPM', type: 'number' },
    { name: 'Output kg/h', type: 'number' },
    { name: 'Viscosity cP', type: 'number' },
  ];
  return { name: 'Process Line', columns, rows };
}

/* ------------------------------------------------------------------ */
/* energy field                                                        */
/* ------------------------------------------------------------------ */

const ENERGY_BASINS = [
  { basin: 'Permian', formation: 'Wolfcamp', lat: 31.85, lon: -102.4, tariff: 0.11 },
  { basin: 'Williston', formation: 'Bakken', lat: 47.9, lon: -103.0, tariff: 0.09 },
  { basin: 'Eagle Ford', formation: 'Eagle Ford', lat: 28.9, lon: -98.5, tariff: 0.1 },
  { basin: 'Gulf Coast', formation: 'Frio', lat: 29.7, lon: -95.2, tariff: 0.13 },
];

/** Synthetic oil and gas field: 20 wells over 24 months with decline and energy use. */
function energyField(): Dataset {
  const rnd = mulberry32(24087);
  const rows: Row[] = [];

  ENERGY_BASINS.forEach((basin, basinIndex) => {
    for (let index = 0; index < 5; index++) {
      const ordinal = basinIndex * 5 + index;
      const well = `${basin.basin} ${String(index + 1).padStart(2, '0')}`;
      const facility = `${basin.basin} Hub`;
      const q0 = between(rnd, 500, 1300);
      const decline = between(rnd, 0.012, 0.032);
      const gor = between(rnd, 800, 2400);
      const depth = Math.round(between(rnd, 6000, 14000));
      const rop = Math.round(between(rnd, 30, 90));
      const drillingDays = Math.round((depth / rop / 24) * between(rnd, 1.1, 1.4));
      const latitude = Math.round((basin.lat + between(rnd, -0.35, 0.35)) * 10000) / 10000;
      const longitude = Math.round((basin.lon + between(rnd, -0.35, 0.35)) * 10000) / 10000;
      const underperformer = ordinal === 3 || ordinal === 9 || ordinal === 15;
      const outperformer = ordinal === 6;

      for (let month = 0; month < 24; month++) {
        let oil = q0 * Math.exp(-decline * month) * between(rnd, 0.95, 1.05);
        if (month >= 18 && underperformer) oil *= 0.65;
        if (month >= 18 && outperformer) oil *= 1.18;
        const waterCut = clamp(0.12 + 0.018 * month + between(rnd, -0.02, 0.02), 0.05, 0.8);
        const water = (oil * waterCut) / (1 - waterCut);
        const gas = (oil * gor) / 1000 * between(rnd, 0.9, 1.1);
        const energy = 2500 + oil * 32 + between(rnd, -300, 300) + (month >= 18 && underperformer ? 900 : 0);
        rows.push({
          __id: rows.length,
          Well: well,
          Facility: facility,
          Basin: basin.basin,
          Formation: basin.formation,
          Date: month < 12 ? `2025-${String(month + 1).padStart(2, '0')}-01` : `2026-${String(month - 11).padStart(2, '0')}-01`,
          'Oil BBL/d': r2(Math.max(10, oil)),
          'Gas MCF/d': r2(Math.max(1, gas)),
          'Water BBL/d': r2(Math.max(0, water)),
          'Energy kWh': Math.round(Math.max(500, energy)),
          'Tariff $/kWh': r2(basin.tariff + between(rnd, -0.01, 0.01)),
          'Reservoir Pressure psi': Math.round(depth * 0.45 - month * 6 + between(rnd, -80, 80)),
          'Depth ft': depth,
          'ROP ft/hr': rop,
          'Drilling Days': drillingDays,
          Latitude: latitude,
          Longitude: longitude,
        });
      }
    }
  });

  const columns: Column[] = [
    { name: 'Well', type: 'string' },
    { name: 'Facility', type: 'string' },
    { name: 'Basin', type: 'string' },
    { name: 'Formation', type: 'string' },
    { name: 'Date', type: 'date' },
    { name: 'Oil BBL/d', type: 'number' },
    { name: 'Gas MCF/d', type: 'number' },
    { name: 'Water BBL/d', type: 'number' },
    { name: 'Energy kWh', type: 'number' },
    { name: 'Tariff $/kWh', type: 'number' },
    { name: 'Reservoir Pressure psi', type: 'number' },
    { name: 'Depth ft', type: 'number' },
    { name: 'ROP ft/hr', type: 'number' },
    { name: 'Drilling Days', type: 'number' },
    { name: 'Latitude', type: 'number' },
    { name: 'Longitude', type: 'number' },
  ];
  return { name: 'Energy Field', columns, rows };
}

/* ------------------------------------------------------------------ */
/* directional survey pad                                              */
/* ------------------------------------------------------------------ */

/** Synthetic directional survey: four wells, 14 stations, a 600 ft closest pair. */
function wellSurveyPad(): Dataset {
  const surveyColumns: Column[] = [
    { name: 'Well', type: 'string' },
    { name: 'Facility', type: 'string' },
    { name: 'Formation', type: 'string' },
    { name: 'MD ft', type: 'number' },
    { name: 'Inclination deg', type: 'number' },
    { name: 'Azimuth deg', type: 'number' },
    { name: 'TVD ft', type: 'number' },
    { name: 'Northing ft', type: 'number' },
    { name: 'Easting ft', type: 'number' },
  ];
  const stations: [string, string, number, number, number, number, number, number][] = [
    ['Vertical A', 'Pad A', 0, 0, 0, 0, 0, 0],
    ['Vertical A', 'Pad A', 3000, 0, 0, 3000, 0, 0],
    ['Vertical A', 'Pad A', 6000, 0, 0, 6000, 0, 0],
    ['Vertical B', 'Pad A', 0, 0, 0, 0, 1000, 0],
    ['Vertical B', 'Pad A', 3000, 0, 0, 3000, 1000, 0],
    ['Vertical B', 'Pad A', 6000, 0, 0, 6000, 1000, 0],
    ['Horizontal C', 'Pad B', 0, 0, 0, 0, 2000, 0],
    ['Horizontal C', 'Pad B', 1500, 60, 0, 1400, 2300, 0],
    ['Horizontal C', 'Pad B', 3000, 90, 0, 2500, 3800, 0],
    ['Horizontal C', 'Pad B', 6000, 90, 0, 2600, 6800, 0],
    ['Horizontal D', 'Pad B', 0, 0, 0, 0, 2000, 600],
    ['Horizontal D', 'Pad B', 1500, 60, 0, 1400, 2300, 600],
    ['Horizontal D', 'Pad B', 3000, 90, 0, 2500, 3800, 600],
    ['Horizontal D', 'Pad B', 6000, 90, 0, 2600, 6800, 600],
  ];
  const rows: Row[] = stations.map(([well, facility, md, inclination, azimuth, tvd, northing, easting], index) => ({
    __id: index,
    Well: well,
    Facility: facility,
    Formation: 'Wolfcamp',
    'MD ft': md,
    'Inclination deg': inclination,
    'Azimuth deg': azimuth,
    'TVD ft': tvd,
    'Northing ft': northing,
    'Easting ft': easting,
  }));
  return { name: 'Well Survey Pad', columns: surveyColumns, rows };
}

/* ------------------------------------------------------------------ */
/* samples + analysis definitions                                      */
/* ------------------------------------------------------------------ */

export const SAMPLES: { key: string; name: string; description: string; build: () => Dataset }[] = [
  { key: 'retail', name: 'Retail Sales', description: '950 orders, 3 regions, 6 sub-categories, geo coordinates', build: retail },
  { key: 'banking', name: 'Private Banking Clients', description: '820 clients, 6 sales segments, portfolio and trade activity', build: banking },
  { key: 'assay', name: 'Plate Assay Run', description: '384 wells, 8 compounds, dose–response and inhibition', build: assay },
  { key: 'marketing', name: 'Brand Share Tracker', description: '720 store/brand promotions with market growth and share change', build: marketing },
  { key: 'production', name: 'Production Line', description: '1,200 work orders, 6 machines, 3 shifts, yield, defects, downtime and OEE', build: production },
  { key: 'process', name: 'Process Line', description: '480 readings, 4 machines, temperature, pressure, flow, speed, output and viscosity', build: processLine },
  { key: 'energy', name: 'Energy Field', description: '20 wells over 24 months with oil, gas, water, decline, energy use and drilling', build: energyField },
  { key: 'survey', name: 'Well Survey Pad', description: '4 directional wells, 14 survey stations, TVD and plan coordinates, 600 ft closest separation', build: wellSurveyPad },
  { key: 'reliability', name: 'Pump Fleet Reliability', description: '12 pumps, 120 failures, run-hour spells, censored tails and downtime', build: reliabilityFleet },
  { key: 'distribution', name: 'Distribution Network', description: '10 distribution centres and 108 stores with demand, delivery dates and geo coordinates', build: supplyNetwork },
];

export function buildDataset(key: string): Dataset {
  const s = SAMPLES.find((x) => x.key === key) ?? SAMPLES[0];
  return s.build();
}

let vseq = 0;
let pseq = 0;
function viz(spec: Partial<VizSpec> & { type: VizSpec['type']; title: string }): VizSpec {
  return { id: `viz-${++vseq}`, agg: 'sum', width: 6, height: 300, ...spec } as VizSpec;
}
function page(title: string, text: string, vizzes: VizSpec[]): Page {
  return { id: `page-${++pseq}`, title, text, vizzes };
}

function retailAnalysis(): Page[] {
  return [
    page(
      'Sales Overview',
      'Retail performance · FY2024 – FY2026\n\nWhich categories still carry margin after discounting? Filter Region to West, then read the profit waterfall on the Profitability page.\n\nThreshold: flag any sub-category below 8% margin.',
      [
        viz({ type: 'kpi', title: 'Total sales', y: 'Sales', agg: 'sum', width: 3, height: 104 }),
        viz({ type: 'kpi', title: 'Total profit', y: 'Profit', agg: 'sum', width: 3, height: 104 }),
        viz({ type: 'kpi', title: 'Orders', y: 'Order ID', agg: 'distinct', width: 3, height: 104 }),
        viz({ type: 'kpi', title: 'Units sold', y: 'Quantity', agg: 'sum', width: 3, height: 104 }),
        viz({ type: 'bar', title: 'Sales by category and segment', x: 'Category', y: 'Sales', colorBy: 'Segment', agg: 'sum', stacked: true, width: 7, height: 290 }),
        viz({ type: 'line', title: 'Monthly sales by region', x: 'Order Date', y: 'Sales', colorBy: 'Region', agg: 'sum', width: 5, height: 290 }),
        viz({ type: 'pie', title: 'Sales by channel', x: 'Channel', y: 'Sales', agg: 'sum', width: 4, height: 280 }),
        viz({ type: 'treemap', title: 'Sub-category revenue', x: 'Sub-Category', y: 'Sales', colorBy: 'Category', agg: 'sum', width: 8, height: 280 }),
        viz({ type: 'crosstable', title: 'Sub-category × segment', x: 'Sub-Category', y: 'Sales', colorBy: 'Segment', agg: 'sum', width: 7, height: 300 }),
        viz({ type: 'map', title: 'Revenue by city', x: 'Latitude', y: 'Longitude', colorBy: 'Region', sizeBy: 'Sales', width: 5, height: 300 }),
      ]
    ),
    page(
      'Profitability',
      'Every order plotted profit against revenue. Select the Furniture points with a drag rectangle: the box plot and waterfall below respond.\n\nWatch discounted tables: high revenue, negative margin.',
      [
        viz({ type: 'scatter', title: 'Profit vs sales, by category', x: 'Sales', y: 'Profit', colorBy: 'Category', logX: true, trend: true, width: 6, height: 320 }),
        viz({ type: 'heatmap', title: 'Profit by region and category', x: 'Region', colorBy: 'Category', y: 'Profit', agg: 'sum', width: 6, height: 320 }),
        viz({ type: 'box', title: 'Order profit distribution', x: 'Category', y: 'Profit', width: 6, height: 300 }),
        viz({ type: 'waterfall', title: 'Profit contribution by sub-category', x: 'Sub-Category', y: 'Profit', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'parallel', title: 'Numeric profile of orders', colorBy: 'Category', width: 12, height: 230 }),
      ]
    ),
    page(
      'Channel detail',
      'Channel economics and shipping cost. The average discount gauge shows how much revenue is given away per order.',
      [
        viz({ type: 'bar', title: 'Units by channel', x: 'Channel', y: 'Quantity', agg: 'sum', horizontal: true, width: 6, height: 260 }),
        viz({ type: 'gauge', title: 'Average order discount', y: 'Discount', agg: 'avg', width: 3, height: 260 }),
        viz({ type: 'kpi', title: 'Shipping cost', y: 'Shipping Cost', agg: 'sum', colorBy: 'Channel', width: 3, height: 260 }),
        viz({ type: 'crosstable', title: 'City revenue by category', x: 'City', y: 'Sales', colorBy: 'Category', agg: 'sum', width: 12, height: 300 }),
      ]
    ),
    page(
      'Relationships',
      'Three dimensions in one view, category-to-channel flow, sales against list value, and small multiples by region. Drag the 3D view to rotate it.',
      [
        viz({ type: 'scatter3d', title: 'Sales, profit and quantity', x: 'Sales', y: 'Profit', sizeBy: 'Quantity', colorBy: 'Category', width: 6, height: 340 }),
        viz({ type: 'network', title: 'Category to channel flow', x: 'Category', y: 'Channel', width: 6, height: 340 }),
        viz({ type: 'bullet', title: 'Sales vs list value by category', x: 'Category', y: 'Sales', sizeBy: 'List Value', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'trellis', title: 'City sales by region', x: 'City', y: 'Sales', colorBy: 'Region', agg: 'sum', width: 6, height: 300 }),
      ]
    ),
    page(
      'Tables & 3D',
      'A raw order table, two summary renderers and two extruded views of the same retail data. Negative minimum profits hang below the zero baseline. Every cell and bar still marks across pages.',
      [
        viz({ type: 'bar3d', title: 'Lowest order profit by sub-category', x: 'Sub-Category', y: 'Profit', agg: 'min', width: 6, height: 320 }),
        viz({ type: 'pie3d', title: 'Sales by channel', x: 'Channel', y: 'Sales', agg: 'sum', width: 6, height: 320 }),
        viz({ type: 'table', title: 'Order detail', width: 12, height: 300 }),
        viz({ type: 'graphicaltable', title: 'Sub-category sales with share', x: 'Sub-Category', y: 'Sales', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'summarytable', title: 'Profit statistics by region', x: 'Region', y: 'Profit', width: 6, height: 300 }),
      ]
    ),
  ];
}

function bankingAnalysis(): Page[] {
  return [
    page(
      'Segment',
      'What should the thresholds be in order to properly balance the segments?\n\nDrag a rectangle on the scatter to mark clients, then compare their share of assets and trades in the pies.\n\nTrade threshold: 6 · Total value threshold: $50,000',
      [
        viz({ type: 'kpi', title: 'Portfolio assets', y: 'Portfolio Value', agg: 'sum', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Accounts', y: 'Customer ID', agg: 'distinct', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Trades', y: 'Trades', agg: 'sum', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Average risk score', y: 'Risk Score', agg: 'avg', width: 3, height: 108 }),
        viz({ type: 'scatter', title: 'Trades by total value', x: 'Total Value', y: 'Trades', colorBy: 'Sales Team', logX: true, logY: true, width: 7, height: 420 }),
        viz({ type: 'pie', title: 'Portfolio assets by segment', x: 'Sales Team', y: 'Portfolio Value', agg: 'sum', width: 5, height: 420 }),
        viz({ type: 'crosstable', title: 'Segment × branch assets', x: 'Sales Team', y: 'Portfolio Value', colorBy: 'Branch', agg: 'sum', width: 7, height: 260 }),
        viz({ type: 'pie', title: 'Trades by segment', x: 'Sales Team', y: 'Trades', agg: 'sum', width: 5, height: 260 }),
      ]
    ),
    page(
      'Risk & tenure',
      'Risk score rises with trade frequency. Mark the ultra-high-net-worth cluster to see how branch exposure shifts.',
      [
        viz({ type: 'bar', title: 'Average risk score by branch', x: 'Branch', y: 'Risk Score', colorBy: 'Sales Team', agg: 'avg', width: 6, height: 300 }),
        viz({ type: 'box', title: 'Total value spread by segment', x: 'Sales Team', y: 'Total Value', width: 6, height: 300 }),
        viz({ type: 'heatmap', title: 'Assets by branch and segment', x: 'Branch', colorBy: 'Sales Team', y: 'Portfolio Value', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'scatter', title: 'Age vs account transactions', x: 'Age', y: 'Account Transactions', colorBy: 'Sales Team', width: 6, height: 300 }),
        viz({ type: 'parallel', title: 'Client profile', colorBy: 'Sales Team', width: 12, height: 220 }),
      ]
    ),
    page(
      'Branches',
      'Branch-level rollup: assets, client counts and average relationship length.',
      [
        viz({ type: 'crosstable', title: 'Assets by branch and segment', x: 'Branch', y: 'Portfolio Value', colorBy: 'Sales Team', agg: 'sum', width: 7, height: 300 }),
        viz({ type: 'bar', title: 'Client count by branch', x: 'Branch', y: 'Customer ID', agg: 'distinct', horizontal: true, width: 5, height: 300 }),
        viz({ type: 'treemap', title: 'Assets by segment and branch', x: 'Sales Team', y: 'Portfolio Value', colorBy: 'Branch', agg: 'sum', width: 7, height: 300 }),
        viz({ type: 'gauge', title: 'Average relationship years', y: 'Relationship Years', agg: 'avg', width: 5, height: 300 }),
      ]
    ),
  ];
}

function assayAnalysis(): Page[] {
  return [
    page(
      'Plate QC',
      'Run summary across four 96-well plates. The treemap shows every well; a lit well is inhibition above 50%.\n\nSelect a compound in the bar chart to isolate its dose–response.',
      [
        viz({ type: 'kpi', title: 'Mean inhibition', y: 'Inhibition %', agg: 'avg', width: 3, height: 110 }),
        viz({ type: 'kpi', title: 'Mean signal', y: 'Signal', agg: 'avg', width: 3, height: 110 }),
        viz({ type: 'kpi', title: 'Cells counted', y: 'Cell Count', agg: 'sum', width: 3, height: 110 }),
        viz({ type: 'kpi', title: 'Mean viability', y: 'Viability %', agg: 'avg', width: 3, height: 110 }),
        viz({ type: 'treemap', title: 'Inhibition by well', x: 'Well', y: 'Inhibition %', colorBy: 'Compound', agg: 'avg', width: 7, height: 340 }),
        viz({ type: 'bar', title: 'Inhibition by compound', x: 'Compound', y: 'Inhibition %', agg: 'avg', horizontal: true, width: 5, height: 340 }),
        viz({ type: 'scatter', title: 'Dose–response', x: 'Concentration', y: 'Inhibition %', colorBy: 'Compound', logX: true, width: 7, height: 320 }),
        viz({ type: 'box', title: 'Inhibition distribution', x: 'Compound', y: 'Inhibition %', width: 5, height: 320 }),
        viz({ type: 'heatmap', title: 'Plate × compound inhibition', x: 'Plate', colorBy: 'Compound', y: 'Inhibition %', agg: 'avg', width: 12, height: 220 }),
      ]
    ),
    page(
      'Dose response',
      'Signal collapses as concentration rises. The gauge reads mean inhibition across the marked wells.',
      [
        viz({ type: 'line', title: 'Mean signal by concentration', x: 'Concentration', y: 'Signal', colorBy: 'Compound', agg: 'avg', width: 8, height: 300 }),
        viz({ type: 'gauge', title: 'Mean inhibition', y: 'Inhibition %', agg: 'avg', width: 4, height: 300 }),
        viz({ type: 'scatter3d', title: 'Cells, viability and inhibition', x: 'Cell Count', y: 'Viability %', sizeBy: 'Inhibition %', colorBy: 'Compound', width: 6, height: 320 }),
        viz({ type: 'crosstable', title: 'Wells by plate and compound', x: 'Plate', y: 'Inhibition %', colorBy: 'Compound', agg: 'avg', width: 6, height: 300 }),
      ]
    ),
  ];
}

function marketingAnalysis(): Page[] {
  return [
    page(
      'Brand Share',
      'Brand share change per promotion level. The BCG-style labels come from the source data; promotion 11 is the neutral baseline.\n\nMark the declining brands to isolate their stores on the map.',
      [
        viz({ type: 'kpi', title: 'Revenue', y: 'Revenue', agg: 'sum', width: 3, height: 106 }),
        viz({ type: 'kpi', title: 'Units', y: 'Units', agg: 'sum', width: 3, height: 106 }),
        viz({ type: 'kpi', title: 'Stores', y: 'Store', agg: 'distinct', width: 3, height: 106 }),
        viz({ type: 'kpi', title: 'Average share change', y: 'Share Change', agg: 'avg', width: 3, height: 106 }),
        viz({ type: 'bar', title: 'Share change by promotion level', x: 'Promotions', y: 'Share Change', colorBy: 'Brand', agg: 'avg', width: 7, height: 300 }),
        viz({ type: 'line', title: 'Share change over time', x: 'Month', y: 'Share Change', colorBy: 'Brand', agg: 'avg', width: 5, height: 300 }),
        viz({ type: 'map', title: 'Store revenue', x: 'Latitude', y: 'Longitude', colorBy: 'Brand', sizeBy: 'Revenue', width: 7, height: 300 }),
        viz({ type: 'scatter', title: 'Market growth vs share change', x: 'Market Growth', y: 'Share Change', colorBy: 'Brand', width: 5, height: 300 }),
        viz({ type: 'crosstable', title: 'Revenue by brand and store type', x: 'Brand', y: 'Revenue', colorBy: 'Store Type', agg: 'sum', width: 6, height: 260 }),
        viz({ type: 'heatmap', title: 'Units by store type and brand', x: 'Store Type', colorBy: 'Brand', y: 'Units', agg: 'sum', width: 6, height: 260 }),
      ]
    ),
    page(
      'Promotion efficiency',
      'Revenue per promotion unit by brand; store-level detail in the cross table.',
      [
        viz({ type: 'combo', title: 'Revenue with market growth overlay', x: 'Store Type', y: 'Revenue', sizeBy: 'Market Growth', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'box', title: 'Share change by brand', x: 'Brand', y: 'Share Change', width: 6, height: 300 }),
        viz({ type: 'treemap', title: 'Units by store and brand', x: 'Store', y: 'Units', colorBy: 'Brand', agg: 'sum', width: 7, height: 300 }),
        viz({ type: 'parallel', title: 'Store performance profile', colorBy: 'Brand', width: 5, height: 300 }),
        viz({ type: 'bullet', title: 'Revenue vs goal by store type', x: 'Store Type', y: 'Revenue', sizeBy: 'Revenue Goal', agg: 'sum', width: 6, height: 280 }),
        viz({ type: 'trellis', title: 'Units by store, split by brand', x: 'Store', y: 'Units', colorBy: 'Brand', agg: 'sum', width: 6, height: 280 }),
        viz({ type: 'crosstable', title: 'Store revenue by brand', x: 'Store', y: 'Revenue', colorBy: 'Brand', agg: 'sum', width: 12, height: 300 }),
      ]
    ),
  ];
}

function productionAnalysis(): Page[] {
  return [
    page(
      'Production performance',
      'Twelve weeks of work orders. Yield is first-pass good units over actual units; OEE multiplies availability, performance and quality.\n\nPress 04 and Weld 07 sit below the line: click them, then read the downtime and yield loss on the Equipment page.\n\nThreshold: add an alert on OEE % below 78 so a slow week announces itself.',
      [
        viz({ type: 'kpi', title: 'Planned units', y: 'Planned Units', agg: 'sum', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Actual units', y: 'Actual Units', agg: 'sum', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'First-pass yield', y: 'Yield %', agg: 'avg', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'OEE', y: 'OEE %', agg: 'avg', width: 3, height: 108 }),
        viz({ type: 'line', title: 'Yield by line over time', x: 'Date', y: 'Yield %', colorBy: 'Line', agg: 'avg', width: 7, height: 300 }),
        viz({ type: 'bullet', title: 'Actual vs planned units by machine', x: 'Machine', y: 'Actual Units', sizeBy: 'Planned Units', agg: 'sum', width: 5, height: 300 }),
        viz({ type: 'waterfall', title: 'Yield loss by machine', x: 'Machine', y: 'Defective Units', agg: 'sum', width: 7, height: 280 }),
        viz({ type: 'pareto', title: 'Downtime by machine', x: 'Machine', y: 'Downtime Min', agg: 'sum', width: 5, height: 280 }),
      ]
    ),
    page(
      'Quality',
      'Defect identification: which machines, shifts and defect types carry the loss.\n\nProcess tab: run the p-chart on Defect Type with one defect type as the defective value to monitor how often that failure mode appears, and keep Cycle Time Sec in an X-bar/R chart for stability.\n\nClick a machine in the defect-rate bar to drill from Machine into Shift — shift-click marks instead.',
      [
        viz({ type: 'kpi', title: 'Defective units', y: 'Defective Units', agg: 'sum', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Mean defect rate', y: 'Defect Rate %', agg: 'avg', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Mean cycle time', y: 'Cycle Time Sec', agg: 'avg', width: 3, height: 108 }),
        viz({ type: 'kpi', title: 'Work orders', y: 'Work Order', agg: 'distinct', width: 3, height: 108 }),
        viz({ type: 'pareto', title: 'Defective units by defect type', x: 'Defect Type', y: 'Defective Units', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'bar', title: 'Defect rate by machine and shift', x: 'Machine', y: 'Defect Rate %', colorBy: 'Shift', agg: 'avg', drillPath: ['Machine', 'Shift'], clickAction: 'drill', width: 6, height: 300 }),
        viz({ type: 'heatmap', title: 'Defect rate by shift and machine', x: 'Shift', colorBy: 'Machine', y: 'Defect Rate %', agg: 'avg', width: 7, height: 300 }),
        viz({ type: 'box', title: 'Cycle time by machine', x: 'Machine', y: 'Cycle Time Sec', width: 5, height: 300 }),
        viz({ type: 'table', title: 'Work orders', width: 12, height: 280 }),
      ]
    ),
    page(
      'Equipment & efficiency',
      'Downtime, availability and OEE by machine. Losses are concentrated where downtime is high and yield is low.\n\nMark a machine in the trellis, then read its orders in Details-on-demand; small multiples show how the shifts differ.',
      [
        viz({ type: 'line', title: 'Downtime by machine over time', x: 'Date', y: 'Downtime Min', colorBy: 'Machine', agg: 'sum', width: 6, height: 300 }),
        viz({ type: 'scatter', title: 'Downtime vs yield', x: 'Downtime Min', y: 'Yield %', colorBy: 'Machine', width: 6, height: 300 }),
        viz({ type: 'gauge', title: 'OEE', y: 'OEE %', agg: 'avg', width: 3, height: 280 }),
        viz({ type: 'bar', title: 'Availability by machine', x: 'Machine', y: 'Availability %', agg: 'avg', width: 4, height: 280 }),
        viz({ type: 'bullet', title: 'Planned vs actual units by product', x: 'Product', y: 'Actual Units', sizeBy: 'Planned Units', agg: 'sum', width: 5, height: 280 }),
        viz({ type: 'trellis', title: 'Cycle time by machine, split by shift', x: 'Machine', y: 'Cycle Time Sec', colorBy: 'Shift', agg: 'avg', width: 6, height: 300 }),
        viz({ type: 'crosstable', title: 'Yield by machine and shift', x: 'Machine', y: 'Yield %', colorBy: 'Shift', agg: 'avg', width: 6, height: 300 }),
      ]
    ),
  ];
}

function genericAnalysis(ds: Dataset): Page[] {
  const nums = ds.columns.filter((c) => c.type === 'number').map((c) => c.name);
  const dimNames = ds.columns.filter((c) => c.type !== 'number').map((c) => c.name);
  const dates = ds.columns.filter((c) => c.type === 'date').map((c) => c.name);
  const distinct = (name: string) => new Set(ds.rows.map((row) => String(row[name] ?? ''))).size;
  // Prefer grouping columns with a readable number of groups; identifiers would
  // otherwise produce one bar per row and one series per distinct value.
  const pickDim = (exclude: string[] = []) =>
    dimNames
      .filter((name) => !exclude.includes(name))
      .sort((a, b) => distinct(a) - distinct(b))
      .find((name) => distinct(name) <= 40) ??
    dimNames.find((name) => !exclude.includes(name));
  const dim0 = pickDim();
  const dim1 = pickDim(dim0 ? [dim0] : []);
  const dims = dim0 ? [dim0, dim1] : [];
  const vizzes: VizSpec[] = [];

  nums.slice(0, 4).forEach((n) => vizzes.push(viz({ type: 'kpi', title: `Total ${n}`, y: n, agg: 'sum', width: 3, height: 104 })));
  if (dims[0] && nums[0]) vizzes.push(viz({ type: 'bar', title: `${nums[0]} by ${dims[0]}`, x: dims[0], y: nums[0], colorBy: dims[1], agg: 'sum', width: 7, height: 290 }));
  if (dates[0] && nums[0]) vizzes.push(viz({ type: 'line', title: `${nums[0]} over ${dates[0]}`, x: dates[0], y: nums[0], agg: 'sum', width: 5, height: 290 }));
  else if (nums[1]) vizzes.push(viz({ type: 'pie', title: `${nums[1]} by ${dims[0] ?? 'group'}`, x: dims[0], y: nums[1], agg: 'sum', width: 5, height: 290 }));
  if (dims[0] && nums[0]) vizzes.push(viz({ type: 'treemap', title: `${nums[0]} by ${dims[0]}`, x: dims[0], y: nums[0], colorBy: dims[1], agg: 'sum', width: 8, height: 280 }));
  if (dims[0] && nums[1]) vizzes.push(viz({ type: 'pie', title: `${nums[1]} share`, x: dims[0], y: nums[1], agg: 'sum', width: 4, height: 280 }));
  if (nums[0] && nums[1]) vizzes.push(viz({ type: 'scatter', title: `${nums[1]} vs ${nums[0]}`, x: nums[0], y: nums[1], colorBy: dims[0], logX: true, width: 6, height: 300 }));
  if (dims[0] && nums[0]) vizzes.push(viz({ type: 'box', title: `${nums[0]} distribution`, x: dims[0], y: nums[0], width: 6, height: 300 }));
  vizzes.push(viz({ type: 'crosstable', title: 'Cross table', x: dims[0], y: nums[0], colorBy: dims[1], agg: 'sum', width: 12, height: 300 }));

  return [page('Overview', 'Auto-generated analysis for the imported data. Use Add visualization to build your own pages.', vizzes)];
}

export function analysisFor(ds: Dataset): Page[] {
  switch (ds.name) {
    case 'Retail Sales':
      return retailAnalysis();
    case 'Private Banking Clients':
      return bankingAnalysis();
    case 'Plate Assay Run':
      return assayAnalysis();
    case 'Brand Share Tracker':
      return marketingAnalysis();
    case 'Production Line':
      return productionAnalysis();
    default:
      return genericAnalysis(ds);
  }
}

/** Finite numeric values, skipping blanks so missing data does not become zero. */
function numericValues(rows: Row[], name: string): number[] {
  const values: number[] = [];
  for (const row of rows) {
    const raw = row[name];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (Number.isFinite(value)) values.push(value);
  }
  return values;
}

export function defaultFilters(ds: Dataset): FilterMap {
  const filters: FilterMap = {};
  for (const col of ds.columns) {
    if (col.type === 'number') {
      const [lo, hi] = extent(numericValues(ds.rows, col.name));
      filters[col.name] = { kind: 'range', min: lo, max: hi };
    } else if (col.type === 'date') {
      const vals = ds.rows.map((r) => String(r[col.name] ?? '').slice(0, 10)).filter(Boolean).sort();
      filters[col.name] = { kind: 'date', from: vals[0] ?? '', to: vals[vals.length - 1] ?? '' };
    } else {
      const set = new Set<string>();
      for (const r of ds.rows) set.add(String(r[col.name] ?? ''));
      if (set.size <= 200) filters[col.name] = { kind: 'values', values: Array.from(set).sort() };
    }
  }
  return filters;
}

type ColumnFilter = Exclude<Filter, { kind: 'expression' }>;

export function applyFilters(rows: Row[], filters: FilterMap): Row[] {
  const conditions: [string, ColumnFilter][] = [];
  const expressions: string[] = [];
  for (const [name, filter] of Object.entries(filters)) {
    if (filter.kind === 'expression') {
      const expr = filter.expr.trim();
      if (expr) expressions.push(expr);
    } else {
      conditions.push([name, filter]);
    }
  }
  if (!conditions.length && !expressions.length) return rows;
  const masks = expressions.map((expr) => expressionMask(rows, expr));
  return rows.filter((row, index) =>
    masks.every((mask) => mask[index]) &&
    conditions.every(([col, f]) => {
      if (f.kind === 'range') {
        const raw = row[col];
        if (raw === null || raw === undefined || raw === '') return f.includeNull !== false;
        const v = Number(raw);
        return Number.isFinite(v) && v >= f.min && v <= f.max;
      }
      if (f.kind === 'values') return f.values.includes(String(row[col] ?? ''));
      const s = String(row[col] ?? '').slice(0, 10);
      if (!s) return f.includeEmpty !== false;
      return (!f.from || s >= f.from) && (!f.to || s <= f.to);
    })
  );
}

/** Expression filters are stored under this key instead of a column name. */
export const EXPRESSION_FILTER_KEY = '@expression';

/** Column list derived from the rows, so expressions work without the dataset. */
function rowColumns(rows: Row[]): Column[] {
  const first = rows[0];
  if (!first) return [];
  return Object.keys(first)
    .filter((name) => name !== '__id')
    .map((name) => ({ name, type: typeof first[name] === 'number' ? 'number' : 'string' }) as Column);
}

function expressionMask(rows: Row[], expr: string): boolean[] {
  if (!rows.length) return [];
  const result = computeFormula(rows, rowColumns(rows), expr, 'auto');
  // A broken expression must not silently empty the workspace; it filters nothing.
  if (result.error) return rows.map(() => true);
  // computeFormula infers a string column for comparison results, so 'true' and
  // 'false' arrive as text; numbers, booleans and blanks are handled too.
  return result.values.map((value) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
    if (value === null || value === undefined) return false;
    const text = String(value).trim();
    if (!text) return false;
    if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return numeric !== 0;
    return true;
  });
}

export function expressionError(rows: Row[], expr: string): string | null {
  if (!expr.trim() || !rows.length) return null;
  return computeFormula(rows, rowColumns(rows), expr, 'auto').error ?? null;
}

/** Comma, semicolon or newline separated values, trimmed and de-duplicated. */
export function parseValueList(text: string): string[] {
  const seen = new Set<string>();
  for (const part of text.split(/[\n,;]+/)) {
    const value = part.trim();
    if (value) seen.add(value);
  }
  return Array.from(seen);
}

export function reconcileFilters(ds: Dataset, prev: FilterMap): FilterMap {
  const defaults = defaultFilters(ds);
  const next: FilterMap = {};
  for (const col of ds.columns) {
    const def = defaults[col.name];
    const old = prev[col.name];
    if (!def) continue;
    if (!old || def.kind !== old.kind) {
      next[col.name] = def;
      continue;
    }
    if (def.kind === 'range' && old.kind === 'range') {
      next[col.name] = {
        kind: 'range',
        min: Math.max(def.min, Math.min(old.min, def.max)),
        max: Math.min(def.max, Math.max(old.max, def.min)),
      };
    } else if (def.kind === 'values' && old.kind === 'values') {
      const present = new Set(ds.rows.map((r) => String(r[col.name] ?? '')));
      const values = old.values.filter((value) => present.has(value));
      next[col.name] = { kind: 'values', values: values.length ? values : def.values };
    } else {
      next[col.name] = old;
    }
  }
  for (const [name, f] of Object.entries(prev)) {
    if (f.kind === 'expression' && f.expr.trim()) next[name] = f;
  }
  return next;
}

export function activeFilterCount(filters: FilterMap, ds: Dataset): number {
  let n = 0;
  for (const [name, f] of Object.entries(filters)) {
    if (f.kind === 'expression') {
      if (f.expr.trim()) n++;
      continue;
    }
    const col = ds.columns.find((c) => c.name === name);
    if (!col) continue;
    if (f.kind === 'values') {
      const distinct = new Set(ds.rows.map((r) => String(r[name] ?? ''))).size;
      if (f.values.length < distinct) n++;
    } else if (f.kind === 'range') {
      const [lo, hi] = extent(numericValues(ds.rows, name));
      if (Math.abs(f.min - lo) > 1e-9 || Math.abs(f.max - hi) > 1e-9) n++;
    } else if (f.kind === 'date') {
      const vals = ds.rows.map((r) => String(r[name] ?? '').slice(0, 10)).filter(Boolean).sort();
      if (f.from !== vals[0] || f.to !== vals[vals.length - 1]) n++;
    }
  }
  return n;
}

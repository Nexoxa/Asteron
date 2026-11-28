import type { Column, ColType, Dataset, Row } from './types';

function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else if (ch === '\t' && out.length === 0 && cur === '' && line.indexOf('\t') >= 0) {
      cur += ch;
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const isNum = (v: string) => v.trim() !== '' && Number.isFinite(Number(v.trim()));
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(v.trim()) && !Number.isNaN(Date.parse(v.trim()));

export function parseCSV(text: string, name = 'Imported CSV'): Dataset {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delimiter = (clean.split('\n')[0].match(/\t/g) || []).length > (clean.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  const lines = clean.split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) throw new Error('The file is empty.');

  const header = delimiter === '\t'
    ? lines[0].split('\t').map((h) => h.replace(/^"|"$/g, '').trim())
    : splitLine(lines[0]).map((h) => h.trim().replace(/^"|"$/g, ''));

  const records: string[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = delimiter === '\t' ? lines[i].split('\t') : splitLine(lines[i]);
    records.push(cells);
  }
  if (!records.length) throw new Error('No data rows found.');

  const columns: Column[] = header.map((h, idx) => {
    const vals = records.map((r) => (r[idx] ?? '').trim()).filter((v) => v !== '');
    let type: ColType = 'string';
    if (vals.length && vals.every(isNum)) type = 'number';
    else if (vals.length && vals.every(isDate)) type = 'date';
    return { name: h || `Column ${idx + 1}`, type };
  });

  const rows: Row[] = records.map((cells, ri) => {
    const row: Row = { __id: ri };
    columns.forEach((c, ci) => {
      const raw = (cells[ci] ?? '').trim();
      if (c.type === 'number') row[c.name] = raw === '' ? null : Number(raw);
      else row[c.name] = raw;
    });
    return row;
  });

  return { name, columns, rows };
}

export function parseJSONRecords(text: string, name = 'Endpoint JSON'): Dataset {
  const data = JSON.parse(text);
  const arr: Row[] = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.data) ? data.data : null;
  if (!arr) throw new Error('Expected a JSON array of objects (or { data: [...] }).');
  const keys = Array.from(new Set(arr.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : []))));
  if (!keys.length) throw new Error('The JSON array has no object keys.');
  const columns: Column[] = keys.map((k) => {
    const vals = arr.map((r) => r?.[k]).filter((v) => v !== null && v !== undefined && v !== '');
    let type: ColType = 'string';
    if (vals.length && vals.every((v) => typeof v === 'number' || isNum(String(v)))) type = 'number';
    else if (vals.length && vals.every((v) => typeof v === 'string' && isDate(v))) type = 'date';
    return { name: k, type };
  });
  const rows: Row[] = arr.map((r, i) => {
    const row: Row = { __id: i };
    for (const c of columns) {
      const v = r?.[c.name];
      row[c.name] = c.type === 'number' ? Number(v) : v === null || v === undefined ? '' : String(v);
    }
    return row;
  });
  return { name, columns, rows };
}

export function toCSV(columns: Column[], rows: Row[]): string {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c.name)).join(',');
  const body = rows.map((r) => columns.map((c) => esc(r[c.name])).join(','));
  return [head, ...body].join('\n');
}

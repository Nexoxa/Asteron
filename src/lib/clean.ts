import type { CleanOp, ColType, Column, Dataset, Row } from './types';

/**
 * Data cleansing.
 *
 * Every step is recorded on the dataset (`cleansing`) so the prepared table
 * explains itself: the lineage panel shows each step with its parameters, and a
 * step is applied only to a copy, never mutating the source rows.
 */

export type CleanResult = {
  dataset: Dataset;
  removed: number;
  changed: number;
};

export const CLEAN_LABELS: Record<CleanOp['op'], string> = {
  dedupe: 'Remove duplicate rows',
  'drop-missing': 'Remove rows with missing values',
  'fill-missing': 'Fill missing values',
  'filter-invalid': 'Filter invalid records',
  'change-type': 'Correct data type',
  trim: 'Standardize values',
  replace: 'Replace values',
  'drop-columns': 'Remove columns',
  'drop-rows': 'Remove rows by value',
  harmonize: 'Harmonize categories',
  'clean-text': 'Clean text',
  'date-part': 'Transform date fields',
  outliers: 'Detect outliers',
};

const missing = (value: unknown) => value === null || value === undefined || value === '';
const text = (value: unknown) => (missing(value) ? '' : String(value));

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const clean = text(value).replace(/[,\s$€£%]/g, '');
  if (!clean || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(clean)) return null;
  const number = Number(clean);
  return Number.isFinite(number) ? number : null;
}

const DATE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/;
const toDate = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const found = value.trim().match(DATE);
    if (!found) return null;
    const [, year, month, day] = found;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(Math.round((value - 25569) * 86400000));
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  return null;
};

/** "2024-03-08" → 2024, 3 or 8. */
const datePart = (value: unknown, part: 'year' | 'month' | 'day'): number | null => {
  const date = toDate(value);
  if (!date) return null;
  const pieces = date.split('-').map(Number);
  return part === 'year' ? pieces[0] : part === 'month' ? pieces[1] : pieces[2];
};

function quantile(sorted: number[], at: number): number {
  const index = (sorted.length - 1) * at;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

function outlierFlags(values: unknown[], method: 'iqr' | 'zscore'): Set<number> {
  const numbers = values.map(toNumber);
  const present = numbers.filter((value): value is number => value !== null).sort((a, b) => a - b);
  const flags = new Set<number>();
  if (present.length < 4) return flags;
  if (method === 'iqr') {
    const low = quantile(present, 0.25);
    const high = quantile(present, 0.75);
    const spread = high - low;
    numbers.forEach((value, index) => {
      if (value !== null && (value < low - 1.5 * spread || value > high + 1.5 * spread)) flags.add(index);
    });
    return flags;
  }
  const mean = present.reduce((sum, value) => sum + value, 0) / present.length;
  const variance = present.reduce((sum, value) => sum + (value - mean) ** 2, 0) / present.length;
  const deviation = Math.sqrt(variance);
  numbers.forEach((value, index) => {
    if (value !== null && deviation > 0 && Math.abs(value - mean) / deviation > 3) flags.add(index);
  });
  return flags;
}

const valueMap = (step: Extract<CleanOp, { op: 'harmonize' }>) => {
  const mapping = new Map<string, string>();
  for (const entry of step.values.split(',')) {
    const [from, to] = entry.split('=').map((part) => part.trim());
    if (from && to) mapping.set(from.toLowerCase(), to);
  }
  return mapping;
};

const parseType = (value: unknown, type: ColType): unknown => {
  if (type === 'number') return toNumber(value);
  if (type === 'date') return toDate(value);
  return missing(value) ? null : String(value);
};

export function applyCleanOps(dataset: Dataset, steps: CleanOp[]): CleanResult {
  // Copies, not shared references: a preview of a type change must never edit
  // the source table's column objects (the next step still sees the real type).
  let columns: Column[] = dataset.columns.map((column) => ({ ...column }));
  let rows = dataset.rows.map((row) => ({ ...row }));
  let removed = 0;

  const newColumn = (name: string, type: ColType): Column => {
    const base = name.trim() || 'Column';
    const taken = new Set(columns.map((column) => column.name));
    let candidate = taken.has(base) ? `${base} (prepared)` : base;
    for (let counter = 2; taken.has(candidate); counter += 1) {
      candidate = `${base} (prepared ${counter})`;
    }
    return { name: candidate, type };
  };

  for (const step of steps) {
    switch (step.op) {
      case 'dedupe': {
        const keys = step.columns?.length ? step.columns : columns.map((column) => column.name);
        const seen = new Set<string>();
        rows = rows.filter((row) => {
          const key = keys.map((name) => text(row[name]).trim().toLowerCase()).join('\u0001');
          if (seen.has(key)) {
            removed += 1;
            return false;
          }
          seen.add(key);
          return true;
        });
        break;
      }
      case 'drop-missing': {
        const keys = step.columns?.length ? step.columns : columns.map((column) => column.name);
        rows = rows.filter((row) => {
          const keep = keys.every((name) => !missing(row[name]));
          if (!keep) removed += 1;
          return keep;
        });
        break;
      }
      case 'fill-missing': {
        if (!columns.some((column) => column.name === step.column)) break;
        for (const row of rows) {
          if (missing(row[step.column])) row[step.column] = parseType(step.value, 'string');
        }
        break;
      }
      case 'filter-invalid': {
        if (!columns.some((column) => column.name === step.column)) break;
        rows = rows.filter((row) => {
          const valid = step.type === 'number' ? toNumber(row[step.column]) !== null : toDate(row[step.column]) !== null;
          if (!valid) removed += 1;
          return valid;
        });
        break;
      }
      case 'change-type': {
        const column = columns.find((entry) => entry.name === step.column);
        if (!column) break;
        column.type = step.type;
        for (const row of rows) row[step.column] = parseType(row[step.column], step.type);
        break;
      }
      case 'trim': {
        for (const row of rows) {
          if (missing(row[step.column])) continue;
          row[step.column] = String(row[step.column]).trim().replace(/\s+/g, ' ');
        }
        break;
      }
      case 'replace': {
        if (!step.find) break;
        const pattern = new RegExp(step.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        for (const row of rows) {
          if (missing(row[step.column])) continue;
          row[step.column] = String(row[step.column]).replace(pattern, step.replace);
        }
        break;
      }
      case 'drop-columns': {
        const drop = new Set(step.columns);
        columns = columns.filter((column) => !drop.has(column.name));
        rows = rows.map((row) => {
          const next: Row = { __id: row.__id };
          for (const column of columns) next[column.name] = row[column.name];
          return next;
        });
        break;
      }
      case 'drop-rows': {
        const drop = new Set(step.values.split(',').map((value) => value.trim().toLowerCase()).filter(Boolean));
        if (!drop.size) break;
        rows = rows.filter((row) => {
          const remove = drop.has(text(row[step.column]).trim().toLowerCase());
          if (remove) removed += 1;
          return !remove;
        });
        break;
      }
      case 'harmonize': {
        const mapping = valueMap(step);
        for (const row of rows) {
          if (missing(row[step.column])) continue;
          const next = mapping.get(String(row[step.column]).trim().toLowerCase());
          if (next !== undefined) row[step.column] = next;
        }
        break;
      }
      case 'clean-text': {
        for (const row of rows) {
          for (const name of step.columns) {
            if (missing(row[name])) continue;
            row[name] = String(row[name]).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ');
          }
        }
        break;
      }
      case 'date-part': {
        const column = newColumn(step.column, 'number');
        columns = [...columns, column];
        for (const row of rows) row[column.name] = datePart(row[step.column], step.part);
        break;
      }
      case 'outliers': {
        const column = newColumn(step.flag, 'string');
        const flags = outlierFlags(rows.map((row) => row[step.column]), step.method);
        columns = [...columns, column];
        rows.forEach((row, index) => {
          row[column.name] = flags.has(index) ? 'Outlier' : 'Inlier';
        });
        break;
      }
      default:
        break;
    }
  }

  const changed = Math.abs(rows.length - dataset.rows.length) + Math.max(0, columns.length - dataset.columns.length);
  return {
    dataset: { ...dataset, columns, rows, cleansing: [...(dataset.cleansing ?? []), ...steps] },
    removed,
    changed,
  };
}

/** A short line per step for the lineage panel. */
export function cleanDetail(step: CleanOp): string {
  switch (step.op) {
    case 'dedupe': {
      return `key: ${step.columns?.length ? step.columns.join(', ') : 'every column'}`;
    }
    case 'drop-missing': {
      return `columns: ${step.columns?.length ? step.columns.join(', ') : 'every column'}`;
    }
    case 'fill-missing': {
      return `${step.column} ← ${step.value || 'blank'}`;
    }
    case 'filter-invalid': {
      return `${step.column} must be a valid ${step.type}`;
    }
    case 'change-type': {
      return `${step.column} → ${step.type}`;
    }
    case 'trim': {
      return `${step.column}: trim and collapse spaces`;
    }
    case 'replace': {
      return `${step.column}: "${step.find}" → "${step.replace}"`;
    }
    case 'drop-columns': {
      return step.columns.join(', ');
    }
    case 'drop-rows': {
      return `${step.column} in ${step.values}`;
    }
    case 'harmonize': {
      return `${step.column}: ${step.values}`;
    }
    case 'clean-text': {
      return step.columns.join(', ');
    }
    case 'date-part': {
      return `${step.column} → ${step.part}`;
    }
    case 'outliers': {
      return `${step.column}: ${step.method === 'iqr' ? 'IQR' : 'z-score'} → ${step.flag}`;
    }
    default:
      return '';
  }
}

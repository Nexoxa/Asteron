import type { Agg, ColType, Column, Dataset, Row, TransformOp } from './types';

/**
 * Data transformation.
 *
 * A step never edits its input table: it builds new rows and columns and is
 * recorded on the output dataset (`transforms`), so the lineage panel can show
 * every step with its parameters and the prepared table can be reproduced.
 */

export type TransformResult = { dataset: Dataset; changed: number };

export const TRANSFORM_LABELS: Record<TransformOp['op'], string> = {
  rename: 'Rename column',
  split: 'Split column',
  combine: 'Combine columns',
  conditional: 'Conditional column',
  math: 'Mathematical transformation',
  string: 'String transformation',
  date: 'Date transformation',
  group: 'Group and aggregate',
  sort: 'Sort rows',
  pivot: 'Pivot table',
  unpivot: 'Unpivot table',
  append: 'Append table',
};

const missing = (value: unknown) => value === null || value === undefined || value === '';
const text = (value: unknown) => (missing(value) ? '' : String(value));
const number = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const clean = text(value).replace(/[,\s$€£%]/g, '');
  if (!clean || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(clean)) return null;
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : null;
};
const date = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const found = value.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!found) return null;
  return `${found[1]}-${found[2].padStart(2, '0')}-${found[3].padStart(2, '0')}`;
};

const NUMERIC: ColType = 'number';

const aggregate = (agg: Agg, values: unknown[]): number | null => {
  const numbers = values.map(number).filter((value): value is number => value !== null);
  if (agg === 'count') return values.length;
  if (agg === 'distinct') return new Set(values.map((value) => text(value))).size;
  if (!numbers.length) return null;
  if (agg === 'sum') return numbers.reduce((sum, value) => sum + value, 0);
  if (agg === 'avg') return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  if (agg === 'min') return Math.min(...numbers);
  if (agg === 'max') return Math.max(...numbers);
  const sorted = [...numbers].sort((a, b) => a - b);
  const mean = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  if (agg === 'median') {
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }
  const variance = numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0) / numbers.length;
  return agg === 'var' ? variance : Math.sqrt(variance);
};

export const AGGREGATIONS: Record<Agg, string> = {
  sum: 'Sum',
  avg: 'Average',
  count: 'Count',
  min: 'Minimum',
  max: 'Maximum',
  median: 'Median',
  distinct: 'Distinct count',
  stdev: 'Standard deviation',
  var: 'Variance',
};

function preparedName(columns: Column[], base: string): string {
  const clean = base.trim() || 'Column';
  const taken = new Set(columns.map((column) => column.name));
  let candidate = taken.has(clean) ? `${clean} (prepared)` : clean;
  for (let counter = 2; taken.has(candidate); counter += 1) candidate = `${clean} (prepared ${counter})`;
  return candidate;
}

function withName(columns: Column[], column: string, name: string | undefined, type: ColType): Column {
  if (name && name.trim() && name.trim() !== column) return { name: preparedName(columns, name), type };
  const existing = columns.find((entry) => entry.name === column);
  return existing ? { ...existing, type } : { name: column, type };
}

export function applyTransformOps(dataset: Dataset, steps: TransformOp[], tables: Dataset[] = []): TransformResult {
  let columns: Column[] = dataset.columns.map((column) => ({ ...column }));
  let rows: Row[] = dataset.rows.map((row) => ({ ...row }));
  let changed = 0;

  const put = (column: Column) => {
    const at = columns.findIndex((entry) => entry.name === column.name);
    columns = at === -1 ? [...columns, column] : columns.map((entry) => (entry.name === column.name ? column : entry));
  };

  for (const step of steps) {
    switch (step.op) {
      case 'rename': {
        const column = columns.find((entry) => entry.name === step.column);
        if (!column || !step.name.trim()) break;
        const next = preparedName(columns.filter((entry) => entry !== column), step.name);
        columns = columns.map((entry) => (entry === column ? { ...entry, name: next } : entry));
        for (const row of rows) {
          row[next] = row[step.column];
          if (next !== step.column) delete row[step.column];
        }
        changed += 1;
        break;
      }
      case 'split': {
        const column = columns.find((entry) => entry.name === step.column);
        if (!column || !step.separator) break;
        const pieces = step.names.filter((name) => name.trim());
        if (!pieces.length) break;
        const index = columns.findIndex((entry) => entry.name === step.column);
        pieces.forEach((name, piece) => {
          const added = { name: preparedName(columns, name), type: 'string' as ColType };
          columns = [...columns, added];
          for (const row of rows) row[added.name] = text(row[step.column]).split(step.separator)[piece]?.trim() ?? '';
        });
        if (index >= 0) changed += pieces.length;
        break;
      }
      case 'combine': {
        const names = step.columns.filter((name) => columns.some((entry) => entry.name === name));
        if (names.length < 1) break;
        const added = { name: preparedName(columns, step.name), type: 'string' as ColType };
        columns = [...columns, added];
        for (const row of rows) row[added.name] = names.map((name) => text(row[name]).trim()).join(step.separator);
        changed += 1;
        break;
      }
      case 'conditional': {
        const added = { name: preparedName(columns, step.name), type: 'string' as ColType };
        columns = [...columns, added];
        for (const row of rows) {
          const value = row[step.column];
          let match = false;
          if (step.operator === 'missing') match = missing(value);
          else if (step.operator === 'contains') match = text(value).toLowerCase().includes(step.value.toLowerCase());
          else if (step.operator === 'equals') match = text(value).toLowerCase() === step.value.toLowerCase();
          else {
            const left = number(value);
            const right = number(step.value);
            if (left !== null && right !== null) match = step.operator === 'gt' ? left > right : left < right;
          }
          row[added.name] = match ? step.then : step.else;
        }
        changed += 1;
        break;
      }
      case 'math': {
        if (!columns.some((entry) => entry.name === step.column)) break;
        const column = withName(columns, step.column, step.name, NUMERIC);
        put(column);
        for (const row of rows) {
          const value = number(row[step.column]) ?? 0;
          const operand = number(step.value) ?? 0;
          row[column.name] =
            step.formula === 'round'
              ? Math.round(value)
              : step.formula === 'abs'
                ? Math.abs(value)
                : step.formula === 'floor'
                  ? Math.floor(value)
                  : step.formula === 'ceil'
                    ? Math.ceil(value)
                    : step.formula === 'add'
                      ? value + operand
                      : step.formula === 'subtract'
                        ? value - operand
                        : step.formula === 'multiply'
                          ? value * operand
                          : operand
                            ? value / operand
                            : null;
        }
        changed += 1;
        break;
      }
      case 'string': {
        if (!columns.some((entry) => entry.name === step.column)) break;
        const column = withName(columns, step.column, step.name, 'string');
        put(column);
        for (const row of rows) {
          const value = text(row[step.column]);
          row[column.name] =
            step.formula === 'upper'
              ? value.toUpperCase()
              : step.formula === 'lower'
                ? value.toLowerCase()
                : step.formula === 'proper'
                  ? value.replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
                  : step.formula === 'trim'
                    ? value.trim().replace(/\s+/g, ' ')
                    : step.formula === 'replace'
                      ? value.split(step.value ?? '').join(step.then ?? '')
                      : step.formula === 'substring'
                        ? value.slice(Math.max(0, (step.start ?? 1) - 1), (step.start ?? 1) - 1 + (step.length ?? 0))
                        : value;
        }
        changed += 1;
        break;
      }
      case 'date': {
        if (!columns.some((entry) => entry.name === step.column)) break;
        const column = withName(columns, step.column, step.name, 'date');
        put(column);
        for (const row of rows) {
          const source = date(row[step.column]);
          if (!source) {
            row[column.name] = null;
            continue;
          }
          const parts = source.split('-').map(Number);
          const day = parts[2];
          let when = new Date(Date.UTC(parts[0], parts[1] - 1, 1));
          if (step.unit === 'years' || step.unit === 'months') {
            // A month or year step keeps the day of month, clamped to the end
            // of the target month: 2024-01-31 + 1 month is 2024-02-29, not
            // 2024-03-02 as a bare Date overflow would produce.
            if (step.unit === 'years') when = new Date(Date.UTC(parts[0] + step.amount, parts[1] - 1, 1));
            else when = new Date(Date.UTC(parts[0], parts[1] - 1 + step.amount, 1));
            const last = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth() + 1, 0)).getUTCDate();
            when = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), Math.min(day, last)));
          } else if (step.unit === 'days') {
            when = new Date(Date.UTC(parts[0], parts[1] - 1, day + step.amount));
          } else {
            when = new Date(Date.UTC(parts[0], parts[1] - 1, day, step.amount));
          }
          row[column.name] = when.toISOString().slice(0, 10);
        }
        changed += 1;
        break;
      }
      case 'group': {
        const by = step.by.filter((name) => columns.some((entry) => entry.name === name));
        if (!by.length || !step.aggregations.length) break;
        const groups = new Map<string, Row[]>();
        for (const row of rows) {
          const key = by.map((name) => text(row[name])).join('\u0001');
          const bucket = groups.get(key);
          if (bucket) bucket.push(row);
          else groups.set(key, [row]);
        }
        const nextColumns: Column[] = by.map((name) => ({ ...(columns.find((entry) => entry.name === name) as Column) }));
        for (const spec of step.aggregations) {
          nextColumns.push({ name: preparedName(nextColumns, spec.name || `${AGGREGATIONS[spec.agg]} of ${spec.column}`), type: NUMERIC });
        }
        rows = [...groups.values()].map((bucket) => {
          const row: Row = {};
          by.forEach((name) => (row[name] = bucket[0][name]));
          step.aggregations.forEach((spec, index) => {
            row[nextColumns[by.length + index].name] = aggregate(spec.agg, bucket.map((entry) => entry[spec.column]));
          });
          return row;
        });
        columns = nextColumns;
        changed += 1;
        break;
      }
      case 'sort': {
        if (!columns.some((entry) => entry.name === step.column)) break;
        const direction = step.direction === 'desc' ? -1 : 1;
        rows = [...rows].sort((left, right) => {
          const a = left[step.column];
          const b = right[step.column];
          const na = number(a);
          const nb = number(b);
          const compare =
            na !== null && nb !== null
              ? na - nb
              : date(a) && date(b)
                ? String(date(a)).localeCompare(String(date(b)))
                : text(a).localeCompare(text(b), undefined, { numeric: true, sensitivity: 'base' });
          return compare * direction;
        });
        changed += 1;
        break;
      }
      case 'pivot': {
        const index = step.index.filter((name) => columns.some((entry) => entry.name === name));
        if (!index.length || !columns.some((entry) => entry.name === step.column)) break;
        if (!columns.some((entry) => entry.name === step.value)) break;
        const keys: string[] = [];
        const groups = new Map<string, Row[]>();
        for (const row of rows) {
          const pivotValue = text(row[step.column]) || '(blank)';
          const key = index.map((name) => text(row[name])).join('\u0001');
          const outer = groups.get(key) ?? [];
          outer.push(row);
          groups.set(key, outer);
          if (!keys.includes(pivotValue)) keys.push(pivotValue);
        }
        const nextColumns: Column[] = index.map((name) => ({ ...(columns.find((entry) => entry.name === name) as Column) }));
        for (const key of keys) nextColumns.push({ name: preparedName(nextColumns, key), type: NUMERIC });
        rows = [...groups.values()].map((bucket) => {
          const row: Row = {};
          index.forEach((name) => (row[name] = bucket[0][name]));
          keys.forEach((key, at) => {
            const values = bucket.filter((entry) => (text(entry[step.column]) || '(blank)') === key);
            row[nextColumns[index.length + at].name] = aggregate(step.agg, values.map((entry) => entry[step.value]));
          });
          return row;
        });
        columns = nextColumns;
        changed += 1;
        break;
      }
      case 'unpivot': {
        const names = step.columns.filter((name) => columns.some((entry) => entry.name === name));
        if (!names.length) break;
        const sources = names.map((name) => columns.find((entry) => entry.name === name) as Column);
        const valueType: ColType = sources.every((entry) => entry.type === 'number')
          ? 'number'
          : sources.every((entry) => entry.type === 'date')
            ? 'date'
            : 'string';
        const keep = columns.filter((entry) => !names.includes(entry.name));
        const labelColumn: Column = { name: preparedName(columns, step.name), type: 'string' };
        const valueColumn: Column = { name: preparedName([...columns, labelColumn], step.valueName), type: valueType };
        const convert = (value: unknown): unknown => {
          if (missing(value)) return null;
          if (valueType === 'number') return number(value) ?? text(value);
          if (valueType === 'date') return date(value) ?? text(value);
          return text(value);
        };
        const nextRows: Row[] = [];
        for (const row of rows) {
          const kept: Row = {};
          keep.forEach((column) => (kept[column.name] = row[column.name]));
          for (const name of names) {
            nextRows.push({ ...kept, [labelColumn.name]: name, [valueColumn.name]: convert(row[name]) });
          }
        }
        rows = nextRows;
        columns = [...keep, labelColumn, valueColumn];
        changed += 1;
        break;
      }
      case 'append': {
        const table = tables.find((entry) => entry.name === step.table);
        if (!table) break;
        const order: string[] = [];
        for (const entry of [...columns, ...table.columns]) {
          if (!order.includes(entry.name)) order.push(entry.name);
        }
        const appended: Column[] = order.map((name) => {
          const left = columns.find((entry) => entry.name === name);
          const right = table.columns.find((entry) => entry.name === name);
          const type = left && right ? (left.type === right.type ? left.type : 'string') : ((left ?? right) as Column).type;
          return { name, type };
        });
        const convert = (value: unknown, type: ColType): unknown => {
          if (missing(value)) return null;
          if (type === 'number') return number(value) ?? text(value);
          if (type === 'date') return date(value) ?? text(value);
          return text(value);
        };
        const merged: Row[] = [];
        for (const row of [...rows, ...table.rows]) {
          const next: Row = {};
          for (const column of appended) next[column.name] = convert(row[column.name], column.type);
          merged.push(next);
        }
        rows = merged;
        columns = appended;
        changed += table.rows.length;
        break;
      }
      default:
        break;
    }
  }

  return {
    dataset: { ...dataset, columns, rows, transforms: [...(dataset.transforms ?? []), ...steps] },
    changed,
  };
}

/** A short line per step for the lineage panel. */
export function transformDetail(step: TransformOp): string {
  switch (step.op) {
    case 'rename':
      return `${step.column} → ${step.name}`;
    case 'split':
      return `${step.column} on "${step.separator}" → ${step.names.join(', ')}`;
    case 'combine':
      return `${step.columns.join(' + ')} → ${step.name}`;
    case 'conditional':
      return `${step.name}: if ${step.column} ${step.operator} "${step.value}" then "${step.then}" else "${step.else}"`;
    case 'math':
      return `${step.column} ${step.formula}${step.value ? ` ${step.value}` : ''}${step.name ? ` → ${step.name}` : ''}`;
    case 'string':
      return `${step.column} ${step.formula}${step.name ? ` → ${step.name}` : ''}`;
    case 'date':
      return `${step.column} ${step.amount >= 0 ? '+' : ''}${step.amount} ${step.unit}${step.name ? ` → ${step.name}` : ''}`;
    case 'group':
      return `by ${step.by.join(', ')} · ${step.aggregations.map((spec) => `${spec.agg} ${spec.column}`).join(', ')}`;
    case 'sort':
      return `${step.column} ${step.direction}`;
    case 'pivot':
      return `${step.column} → columns · ${step.agg} ${step.value}`;
    case 'unpivot':
      return `${step.columns.join(', ')} → ${step.name} / ${step.valueName}`;
    case 'append':
      return `rows appended from ${step.table}`;
    default:
      return '';
  }
}

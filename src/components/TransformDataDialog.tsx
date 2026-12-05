import { useMemo, useState, type ReactNode } from 'react';
import { applyTransformOps, AGGREGATIONS, TRANSFORM_LABELS } from '../lib/transform';
import type { Agg, Dataset, TransformOp } from '../lib/types';

type Props = {
  dataset: Dataset;
  tables: Dataset[];
  onApply: (transformed: Dataset) => void;
  onClose: () => void;
};

const OPS = Object.keys(TRANSFORM_LABELS) as TransformOp['op'][];
const list = (value: string) => value.split(',').map((part) => part.trim()).filter(Boolean);
const MATH = ['round', 'abs', 'floor', 'ceil', 'add', 'subtract', 'multiply', 'divide'] as const;
const STRING = ['upper', 'lower', 'proper', 'trim', 'replace', 'substring'] as const;
const OPERATORS = ['contains', 'equals', 'gt', 'lt', 'missing'] as const;

export default function TransformDataDialog({ dataset, tables, onApply, onClose }: Props) {
  const first = dataset.columns[0]?.name ?? '';
  const [op, setOp] = useState<TransformOp['op']>('rename');
  const [column, setColumn] = useState(first);
  const [second, setSecond] = useState(dataset.columns[1]?.name ?? first);
  const [columns, setColumns] = useState(first);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [then, setThen] = useState('');
  const [otherwise, setOtherwise] = useState('');
  const [start, setStart] = useState(1);
  const [length, setLength] = useState(3);
  const [operator, setOperator] = useState<(typeof OPERATORS)[number]>('contains');
  const [formula, setFormula] = useState<string>('round');
  const [agg, setAgg] = useState<Agg>('sum');
  const [by, setBy] = useState(first);
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [separator, setSeparator] = useState('-');
  const [unit, setUnit] = useState<'years' | 'months' | 'days' | 'hours'>('months');
  const [amount, setAmount] = useState(1);
  const [table, setTable] = useState(tables[0]?.name ?? '');
  const [steps, setSteps] = useState<TransformOp[]>([]);

  const pending = (): TransformOp | null => {
    switch (op) {
      case 'rename':
        return name.trim() ? { op, column, name } : null;
      case 'split':
        return separator && list(columns).length ? { op, column, separator, names: list(columns) } : null;
      case 'combine':
        return name.trim() && list(columns).length ? { op, columns: list(columns), separator, name } : null;
      case 'conditional':
        return name.trim() ? { op, name, column, operator, value, then, else: otherwise } : null;
      case 'math':
        return { op, column, formula: formula as Extract<TransformOp, { op: 'math' }>['formula'], value, name };
      case 'string':
        return {
          op,
          column,
          formula: formula as Extract<TransformOp, { op: 'string' }>['formula'],
          value,
          then,
          start,
          length,
          name,
        };
      case 'date':
        return { op, column, unit, amount, name };
      case 'group':
        return by.trim() && column ? { op, by: list(by), aggregations: [{ column, agg, name }] } : null;
      case 'sort':
        return { op, column, direction };
      case 'pivot':
        return list(columns).length ? { op, index: list(columns), column: second, value: column, agg } : null;
      case 'unpivot':
        return name.trim() && list(columns).length ? { op, columns: list(columns), name, valueName: then || 'Value' } : null;
      case 'append':
        return table ? { op, table } : null;
      default:
        return null;
    }
  };

  const step = pending();
  const current = useMemo(() => applyTransformOps(dataset, steps, tables), [dataset, steps, tables]);
  const next = useMemo(
    () => (step ? applyTransformOps(dataset, [...steps, step], tables) : null),
    [dataset, tables, steps, op, column, second, columns, name, value, then, start, length, operator, formula, agg, by, direction, separator, unit, amount, table]
  );
  const shown = (next?.dataset ?? current.dataset);
  const preview = shown.rows.slice(0, 5);
  const showColumns = shown.columns.slice(0, 8);

  const field = (label: string, input: ReactNode) => (
    <label className="field">
      <span>{label}</span>
      {input}
    </label>
  );
  const select = (value: string, onChange: (next: string) => void, options: readonly string[]) => (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal calc-modal">
        <div className="modal-head">
          <span>Transform data</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="field-grid">
            {field('Step', select(op, (next) => { setOp(next as TransformOp['op']); setFormula(next === 'string' ? 'upper' : 'round'); }, OPS))}
            {op !== 'combine' && op !== 'group' && op !== 'pivot' && op !== 'unpivot' &&
              field('Column', select(column, setColumn, dataset.columns.map((entry) => entry.name)))}
          </div>

          {op === 'rename' && field('New name', <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Profit per unit" />)}
          {op === 'split' && (
            <div className="field-grid">
              {field('Delimiter', <input value={separator} onChange={(e) => setSeparator(e.target.value)} placeholder="-" />)}
              {field('New columns (comma separated)', <input value={columns} onChange={(e) => setColumns(e.target.value)} placeholder="Ship month, Ship day" />)}
            </div>
          )}
          {op === 'combine' && (
            <div className="field-grid">
              {field('Columns (comma separated)', <input value={columns} onChange={(e) => setColumns(e.target.value)} />)}
              {field('Separator', <input value={separator} onChange={(e) => setSeparator(e.target.value)} />)}
              {field('New name', <input value={name} onChange={(e) => setName(e.target.value)} />)}
            </div>
          )}
          {op === 'conditional' && (
            <>
              <div className="field-grid">
                {field('Condition', select(operator, (next) => setOperator(next as typeof operator), OPERATORS))}
                {field('Value', <input value={value} onChange={(e) => setValue(e.target.value)} />)}
              </div>
              <div className="field-grid">
                {field('Then', <input value={then} onChange={(e) => setThen(e.target.value)} placeholder="High" />)}
                {field('Else', <input value={otherwise} onChange={(e) => setOtherwise(e.target.value)} placeholder="Low" />)}
                {field('New column', <input value={name} onChange={(e) => setName(e.target.value)} />)}
              </div>
            </>
          )}
          {op === 'math' && (
            <div className="field-grid">
              {field('Operation', select(formula, setFormula, MATH))}
              {field('Operand / new name', <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="0.9" />)}
              {field('New column (blank edits in place)', <input value={name} onChange={(e) => setName(e.target.value)} />)}
            </div>
          )}
          {op === 'string' && (
            <>
              <div className="field-grid">
                {field('Operation', select(formula, setFormula, STRING))}
                {field('Find / value', <input value={value} onChange={(e) => setValue(e.target.value)} />)}
                {field('Replace with', <input value={then} onChange={(e) => setThen(e.target.value)} />)}
              </div>
              <div className="field-grid">
                {field('Start (substring)', <input type="number" value={start} onChange={(e) => setStart(Number(e.target.value))} />)}
                {field('Length (substring)', <input type="number" value={length} onChange={(e) => setLength(Number(e.target.value))} />)}
                {field('New column (blank edits in place)', <input value={name} onChange={(e) => setName(e.target.value)} />)}
              </div>
            </>
          )}
          {op === 'date' && (
            <div className="field-grid">
              {field('Unit', select(unit, (next) => setUnit(next as typeof unit), ['years', 'months', 'days', 'hours']))}
              {field('Amount (negative subtracts)', <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />)}
              {field('New column (blank edits in place)', <input value={name} onChange={(e) => setName(e.target.value)} />)}
            </div>
          )}
          {op === 'group' && (
            <div className="field-grid">
              {field('Group by (comma separated)', <input value={by} onChange={(e) => setBy(e.target.value)} />)}
              {field('Aggregate column', select(column, setColumn, dataset.columns.map((entry) => entry.name)))}
              {field('Aggregation', select(agg, (next) => setAgg(next as Agg), Object.keys(AGGREGATIONS)))}
            </div>
          )}
          {op === 'sort' && field('Direction', select(direction, (next) => setDirection(next as 'asc' | 'desc'), ['asc', 'desc']))}
          {op === 'pivot' && (
            <div className="field-grid">
              {field('Keep columns (index)', <input value={columns} onChange={(e) => setColumns(e.target.value)} />)}
              {field('Pivot column', select(second, setSecond, dataset.columns.map((entry) => entry.name)))}
              {field('Values', select(column, setColumn, dataset.columns.map((entry) => entry.name)))}
              {field('Aggregation', select(agg, (next) => setAgg(next as Agg), Object.keys(AGGREGATIONS)))}
            </div>
          )}
          {op === 'append' && (
            <div className="field-grid">
              {field('Reference table', select(table, setTable, tables.map((entry) => entry.name)))}
              {!tables.length && field('No reference table yet', <span className="muted">File → Add reference table…</span>)}
            </div>
          )}
          {op === 'unpivot' && (
            <div className="field-grid">
              {field('Columns to unpivot', <input value={columns} onChange={(e) => setColumns(e.target.value)} />)}
              {field('Name column', <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Attribute" />)}
              {field('Value column', <input value={then} onChange={(e) => setThen(e.target.value)} placeholder="Value" />)}
            </div>
          )}

          <div className="clean-add">
            <button className="tbtn" disabled={!step} onClick={() => step && setSteps([...steps, step])}>
              Add step{step ? ` · ${TRANSFORM_LABELS[op]}` : ''}
            </button>
            <span className="muted">{step ? `preview · ${shown.rows.length.toLocaleString()} rows` : 'Choose the parameters for a valid step'}</span>
          </div>

          <div className="clean-steps">
            {steps.length === 0 ? (
              <span className="muted">No steps yet. Steps run in order and are recorded in the table lineage.</span>
            ) : (
              <ol>
                {steps.map((entry, index) => (
                  <li key={index}>
                    <span>{TRANSFORM_LABELS[entry.op]}</span>
                    <button className="icon-btn" onClick={() => setSteps(steps.filter((_, at) => at !== index))}>✕</button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="calc-preview">
            <div className="calc-preview-head">
              <span>Preview</span>
              <span>{current.dataset.rows.length.toLocaleString()} → {shown.rows.length.toLocaleString()} rows · {shown.columns.length} columns</span>
            </div>
            <table className="calc-table">
              <thead>
                <tr>{showColumns.map((entry) => <th key={entry.name}>{entry.name}</th>)}</tr>
              </thead>
              <tbody>
                {preview.map((row, index) => (
                  <tr key={index}>{showColumns.map((entry) => <td key={entry.name}>{String(row[entry.name] ?? '')}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="modal-foot">
          <span className="muted">Steps run on the full table, never edit the source, and are recorded in the lineage panel.</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button className="tbtn primary" disabled={!steps.length} onClick={() => onApply(applyTransformOps(dataset, steps, tables).dataset)}>
            Apply {steps.length} step{steps.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}

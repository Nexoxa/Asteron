import { useMemo, useState } from 'react';
import { applyCleanOps, CLEAN_LABELS } from '../lib/clean';
import type { CleanOp, ColType, Dataset } from '../lib/types';

type Props = {
  dataset: Dataset;
  onApply: (cleaned: Dataset) => void;
  onClose: () => void;
};

const OPS = Object.keys(CLEAN_LABELS) as CleanOp['op'][];
const list = (value: string) => value.split(',').map((part) => part.trim()).filter(Boolean);

export default function CleanDataDialog({ dataset, onApply, onClose }: Props) {
  const [op, setOp] = useState<CleanOp['op']>('dedupe');
  const [column, setColumn] = useState(dataset.columns[0]?.name ?? '');
  const [columns, setColumns] = useState(dataset.columns[0]?.name ?? '');
  const [value, setValue] = useState('0');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [invalidType, setInvalidType] = useState<'number' | 'date'>('number');
  const [resultType, setResultType] = useState<ColType>('number');
  const [part, setPart] = useState<'year' | 'month' | 'day'>('year');
  const [method, setMethod] = useState<'iqr' | 'zscore'>('iqr');
  const [flag, setFlag] = useState('Outlier');
  const [mapping, setMapping] = useState('');
  const [steps, setSteps] = useState<CleanOp[]>([]);

  const pending = (): CleanOp | null => {
    switch (op) {
      case 'dedupe':
      case 'drop-missing':
        return { op, columns: list(columns) };
      case 'fill-missing':
        return { op, column, value };
      case 'filter-invalid':
        return { op, column, type: invalidType };
      case 'change-type':
        return { op, column, type: resultType };
      case 'trim':
        return { op, column };
      case 'replace':
        return find ? { op, column, find, replace } : null;
      case 'drop-columns':
      case 'clean-text':
        return list(columns).length ? { op, columns: list(columns) } : null;
      case 'drop-rows':
        return { op, column, values: columns };
      case 'harmonize':
        return column && mapping ? { op, column, values: mapping } : null;
      case 'date-part':
        return { op, column, part };
      case 'outliers':
        return { op, column, method, flag: flag.trim() || 'Outlier' };
      default:
        return null;
    }
  };

  const next = useMemo(() => {
    const step = pending();
    return step ? applyCleanOps(dataset, [...steps, step]) : null;
  }, [dataset, steps, op, column, columns, value, find, replace, invalidType, resultType, part, method, flag, mapping]);

  const current = useMemo(() => applyCleanOps(dataset, steps), [dataset, steps]);
  const preview = (next?.dataset ?? current.dataset).rows.slice(0, 5);
  const previewColumns = (next?.dataset ?? current.dataset).columns;
  const step = pending();

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal calc-modal">
        <div className="modal-head">
          <span>Clean data</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="field-grid">
            <label className="field">
              <span>Step</span>
              <select value={op} onChange={(e) => setOp(e.target.value as CleanOp['op'])}>
                {OPS.map((key) => <option key={key} value={key}>{CLEAN_LABELS[key]}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Column</span>
              <select value={column} onChange={(e) => setColumn(e.target.value)}>
                {dataset.columns.map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
              </select>
            </label>
          </div>

          {(op === 'dedupe' || op === 'drop-missing' || op === 'drop-columns' || op === 'clean-text') && (
            <label className="field">
              <span>{op === 'dedupe' || op === 'drop-missing' ? 'Key columns (comma separated, blank for every column)' : 'Columns (comma separated)'}</span>
              <input value={columns} onChange={(e) => setColumns(e.target.value)} placeholder={op === 'drop-columns' ? 'Notes, Owner' : 'Category'} />
            </label>
          )}
          {op === 'fill-missing' && (
            <label className="field">
              <span>Fill with</span>
              <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Unknown" />
            </label>
          )}
          {op === 'replace' && (
            <div className="field-grid">
              <label className="field">
                <span>Find</span>
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Ltd." />
              </label>
              <label className="field">
                <span>Replace with</span>
                <input value={replace} onChange={(e) => setReplace(e.target.value)} placeholder="Ltd" />
              </label>
            </div>
          )}
          {op === 'filter-invalid' && (
            <label className="field">
              <span>Valid type</span>
              <select value={invalidType} onChange={(e) => setInvalidType(e.target.value as 'number' | 'date')}>
                <option value="number">Number</option>
                <option value="date">Date</option>
              </select>
            </label>
          )}
          {op === 'change-type' && (
            <label className="field">
              <span>Convert to</span>
              <select value={resultType} onChange={(e) => setResultType(e.target.value as ColType)}>
                <option value="number">Number</option>
                <option value="string">Text</option>
                <option value="date">Date</option>
              </select>
            </label>
          )}
          {op === 'drop-rows' && (
            <label className="field">
              <span>Remove rows where the column has one of these values (comma separated)</span>
              <input value={columns} onChange={(e) => setColumns(e.target.value)} placeholder="Returned, Cancelled" />
            </label>
          )}
          {op === 'harmonize' && (
            <label className="field">
              <span>Value mapping (from=to, comma separated)</span>
              <input value={mapping} onChange={(e) => setMapping(e.target.value)} placeholder="NY=New York, CA=California" />
            </label>
          )}
          {op === 'date-part' && (
            <label className="field">
              <span>Extract</span>
              <select value={part} onChange={(e) => setPart(e.target.value as 'year' | 'month' | 'day')}>
                <option value="year">Year</option>
                <option value="month">Month</option>
                <option value="day">Day</option>
              </select>
            </label>
          )}
          {op === 'outliers' && (
            <div className="field-grid">
              <label className="field">
                <span>Method</span>
                <select value={method} onChange={(e) => setMethod(e.target.value as 'iqr' | 'zscore')}>
                  <option value="iqr">1.5 × IQR</option>
                  <option value="zscore">|z| &gt; 3</option>
                </select>
              </label>
              <label className="field">
                <span>Flag column</span>
                <input value={flag} onChange={(e) => setFlag(e.target.value)} />
              </label>
            </div>
          )}

          <div className="clean-add">
            <button className="tbtn" disabled={!step} onClick={() => step && setSteps([...steps, step])}>
              Add step{step ? ` · ${CLEAN_LABELS[op]}` : ''}
            </button>
            <span className="muted">
              {step
                ? `${next?.removed.toLocaleString()} rows removed by this step`
                : 'Choose the parameters for a valid step'}
            </span>
          </div>

          <div className="clean-steps">
            {steps.length === 0 ? (
              <span className="muted">No steps yet. Steps run in order and are recorded in the table lineage.</span>
            ) : (
              <ol>
                {steps.map((entry, index) => (
                  <li key={index}>
                    <span>{CLEAN_LABELS[entry.op]}</span>
                    <button className="icon-btn" onClick={() => setSteps(steps.filter((_, at) => at !== index))}>✕</button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="calc-preview">
            <div className="calc-preview-head">
              <span>Preview</span>
              <span>
                {current.dataset.rows.length.toLocaleString()} → {(next?.dataset ?? current.dataset).rows.length.toLocaleString()} rows ·{' '}
                {(next?.dataset ?? current.dataset).columns.length} columns · first rows
              </span>
            </div>
            <table className="calc-table">
              <thead>
                <tr>
                  <th>#</th>
                  {previewColumns.map((entry) => <th key={entry.name}>{entry.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {preview.map((row, index) => (
                  <tr key={index}>
                    <td>{index + 1}</td>
                    {previewColumns.map((entry) => <td key={entry.name}>{String(row[entry.name] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {op === 'drop-rows' && (
            <span className="muted">Removes rows whose value is in the list, for example a status you do not want.</span>
          )}
        </div>
        <div className="modal-foot">
          <span className="muted">The steps run on the full table and are recorded in the lineage panel.</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button
            className="tbtn primary"
            disabled={!steps.length}
            onClick={() => {
              const cleaned = applyCleanOps(dataset, steps);
              onApply({ ...cleaned.dataset, name: dataset.name });
            }}
          >
            Apply {steps.length} step{steps.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}

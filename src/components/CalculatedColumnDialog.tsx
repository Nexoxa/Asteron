import { useMemo, useState } from 'react';
import type { ColType, Column, Row } from '../lib/types';
import { computeFormula, FORMULA_FUNCTIONS } from '../lib/formula';

type Props = {
  columns: Column[];
  rows: Row[];
  onSave: (spec: { name: string; formula: string; type: 'auto' | ColType }) => void;
  onClose: () => void;
};

export default function CalculatedColumnDialog({ columns, rows, onSave, onClose }: Props) {
  const [name, setName] = useState('');
  const [formula, setFormula] = useState('');
  const [type, setType] = useState<'auto' | ColType>('auto');

  const result = useMemo(
    () => (formula.trim() ? computeFormula(rows.slice(0, 400), columns, formula, type) : null),
    [rows, columns, formula, type]
  );

  const trimmedName = name.trim();
  const duplicate = columns.some((column) => column.name.toLowerCase() === trimmedName.toLowerCase());
  const reserved = trimmedName === '__id';
  const error = result?.error ?? (duplicate ? 'A column with this name already exists.' : reserved ? '__id is reserved.' : '');
  const valid = !!trimmedName && !!formula.trim() && !error;
  const source = columns[0]?.name;
  const preview = rows.slice(0, 5);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal calc-modal">
        <div className="modal-head">
          <span>Add calculated column</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="field-grid">
            <label className="field">
              <span>Column name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Margin %" />
            </label>
            <label className="field">
              <span>Result type</span>
              <select value={type} onChange={(e) => setType(e.target.value as 'auto' | ColType)}>
                <option value="auto">Auto ({result?.type ?? 'detect'})</option>
                <option value="number">Number</option>
                <option value="string">Text</option>
                <option value="date">Date</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span>Formula</span>
            <textarea
              className="formula-input"
              value={formula}
              spellCheck={false}
              onChange={(e) => setFormula(e.target.value)}
              placeholder={'ROUND([Profit] / [Sales] * 100, 1)'}
            />
          </label>

          <div className="calc-syntax">
            <span>Use <code>[Column name]</code> for columns and function names in CAPS.</span>
            <span>+ − × ÷ ^ · comparisons = != &gt; &gt;= &lt; &lt;= · AND with &amp;&amp;, OR with ||</span>
          </div>

          <div className="calc-preview">
            <div className="calc-preview-head">
              <span>Preview</span>
              <span>{result && !result.error ? `${result.values.length} sampled rows · ${result.type}` : 'waiting for a valid formula'}</span>
            </div>
            {error ? (
              <div className="dialog-error">{error}</div>
            ) : result ? (
              <table className="calc-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {source && <th>{source}</th>}
                    <th>{trimmedName || 'Result'}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row, index) => (
                    <tr key={index}>
                      <td>{index + 1}</td>
                      {source && <td>{String(row[source] ?? '')}</td>}
                      <td className="calc-result">{String(result.values[index] ?? '')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="calc-empty">Enter a formula to preview the first rows.</div>
            )}
          </div>

          <details className="calc-help">
            <summary>Functions and examples</summary>
            <ul>
              {FORMULA_FUNCTIONS.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <p><code>IF([Profit] &lt; 0, "Loss", "Gain")</code> · <code>ROUND([Profit] / [Sales] * 100, 1)</code> · <code>YEAR([Order Date])</code></p>
          </details>
        </div>
        <div className="modal-foot">
          <span className="muted">The formula runs on the full data when you add the column.</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button
            className="tbtn primary"
            disabled={!valid}
            onClick={() => valid && onSave({ name: trimmedName, formula: formula.trim(), type })}
          >
            Add column
          </button>
        </div>
      </div>
    </div>
  );
}

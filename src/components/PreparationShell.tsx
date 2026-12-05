import type { ReactNode } from 'react';
import type { Column, Row } from '../lib/types';

/**
 * Shared scaffolding for the preparation dialogs. The clean and transform
 * dialogs use the same shell, step list and preview table, so those live here
 * once instead of being copied into both.
 */

export function PrepShell({
  title,
  onClose,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal calc-modal">
        <div className="modal-head">
          <span>{title}</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{footer}</div>
      </div>
    </div>
  );
}

export function PrepFooter({
  note,
  steps,
  onCancel,
  onApply,
}: {
  note: string;
  steps: number;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <>
      <span className="muted">{note}</span>
      <button className="tbtn" onClick={onCancel}>Cancel</button>
      <button className="tbtn primary" disabled={!steps} onClick={onApply}>
        Apply {steps} step{steps === 1 ? '' : 's'}
      </button>
    </>
  );
}

export function PrepSteps({
  labels,
  steps,
  onRemove,
  empty,
}: {
  labels: Record<string, string>;
  steps: { op: string }[];
  onRemove: (index: number) => void;
  empty: string;
}) {
  return (
    <div className="clean-steps">
      {steps.length === 0 ? (
        <span className="muted">{empty}</span>
      ) : (
        <ol>
          {steps.map((step, index) => (
            <li key={index}>
              <span>{labels[step.op] ?? step.op}</span>
              <button className="icon-btn" onClick={() => onRemove(index)}>✕</button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function PrepPreview({
  caption,
  columns,
  rows,
  numbered = false,
}: {
  caption: string;
  columns: Column[];
  rows: Row[];
  numbered?: boolean;
}) {
  return (
    <div className="calc-preview">
      <div className="calc-preview-head">
        <span>Preview</span>
        <span>{caption}</span>
      </div>
      <table className="calc-table">
        <thead>
          <tr>
            {numbered && <th>#</th>}
            {columns.map((entry) => <th key={entry.name}>{entry.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {numbered && <td>{index + 1}</td>}
              {columns.map((entry) => <td key={entry.name}>{String(row[entry.name] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

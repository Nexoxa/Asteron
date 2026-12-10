import { useState } from 'react';
import type { Column, Page } from '../lib/types';
import {
  applyPageTemplate,
  loadPageTemplates,
  makePageTemplate,
  removePageTemplate,
  savePageTemplates,
  templateFit,
  upsertPageTemplate,
  type PageTemplate,
} from '../lib/pageTemplates';

type Props = {
  page?: Page;
  columns: Column[];
  onApply: (page: Page, skipped: number) => void;
  onClose: () => void;
};

export default function PageTemplatesDialog({ page, columns, onApply, onClose }: Props) {
  const [templates, setTemplates] = useState<PageTemplate[]>(() => loadPageTemplates());
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const persist = (next: PageTemplate[]) => {
    setTemplates(next);
    if (!savePageTemplates(next)) setError('The browser could not store the template library.');
  };

  const save = () => {
    setError('');
    setMessage('');
    if (!page) {
      setError('There is no active page to save.');
      return;
    }
    try {
      const template = makePageTemplate(name || page.title, page);
      persist(upsertPageTemplate(templates, template));
      setName('');
      setMessage(`Saved “${template.name}” on this device.`);
    } catch (reason: any) {
      setError(reason?.message ?? 'Could not save the template.');
    }
  };

  const remove = (template: PageTemplate) => {
    persist(removePageTemplate(templates, template.id));
    setMessage(`Removed “${template.name}”.`);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal templates-modal">
        <div className="modal-head">
          <span>Page templates</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <p className="mutedsmall">
            Save a page layout and reuse it on another table. Templates store page text, visualizations and components,
            not data rows or credentials. They stay in this browser.
          </p>
          <div className="template-save">
            <label>
              <span>Template name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={page?.title || 'Sales overview'}
                maxLength={80}
                onKeyDown={(event) => event.key === 'Enter' && save()}
              />
            </label>
            <button className="tbtn primary" onClick={save} disabled={!page}>
              Save current page
            </button>
          </div>
          {message && <div className="dialog-note">{message}</div>}
          {error && <div className="dialog-error">{error}</div>}

          {templates.length === 0 ? (
            <div className="template-empty">
              No templates yet. Save the current page to build your library.
            </div>
          ) : (
            <div className="template-list">
              {templates.map((template) => {
                const fit = templateFit(template, columns);
                const visualCount = template.page.vizzes.length;
                const componentCount = template.page.components?.length ?? 0;
                return (
                  <div key={template.id} className="template-row">
                    <div className="template-info">
                      <strong>{template.name}</strong>
                      <span>
                        {new Date(template.createdAt).toLocaleDateString()} · {visualCount} visual
                        {visualCount === 1 ? '' : 's'}
                        {componentCount ? ` · ${componentCount} component${componentCount === 1 ? '' : 's'}` : ''}
                      </span>
                      {fit.missing.length > 0 && (
                        <span className="template-warning">
                          Missing here: {fit.missing.join(', ')} · {fit.skippedVizzes} visual
                          {fit.skippedVizzes === 1 ? '' : 's'} will be skipped
                        </span>
                      )}
                    </div>
                    <div className="template-actions">
                      <button
                        className="tbtn primary"
                        onClick={() => {
                          const result = applyPageTemplate(template, columns);
                          onApply(result.page, result.skipped);
                        }}
                        disabled={!fit.usable}
                        title={fit.usable ? 'Add this template as a new page' : 'No content fits the current columns'}
                      >
                        Apply
                      </button>
                      <button className="icon-btn" onClick={() => remove(template)} title={`Delete ${template.name}`}>
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="modal-foot">
          <span className="muted">Local template library · no data rows stored</span>
          <button className="tbtn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

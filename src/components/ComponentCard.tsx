import type { DashboardAction, DocumentParameter, Page, PageComponent } from '../lib/types';
import { actionSummary, componentColumns, componentHeight, substituteParameters } from '../lib/dashboard';

type Props = {
  component: PageComponent;
  parameters: DocumentParameter[];
  pages: Page[];
  editing: boolean;
  onAction: (action: DashboardAction) => void;
  onEdit: () => void;
  onRemove: () => void;
};

export default function ComponentCard({
  component,
  parameters,
  pages,
  editing,
  onAction,
  onEdit,
  onRemove,
}: Props) {
  const title = substituteParameters(component.title, parameters) || component.type;
  const caption = substituteParameters(component.text ?? '', parameters);

  return (
    <section
      className={`viz-card comp-card comp-${component.type}`}
      style={{ gridColumn: `span ${componentColumns(component)}`, height: componentHeight(component) }}
    >
      <header className="viz-head">
        <span className="viz-title" title={title}>
          {title}
        </span>
        {editing && (
          <button className="icon-btn" onClick={onEdit} title="Component properties">
            ✎
          </button>
        )}
        {editing && (
          <button className="icon-btn" onClick={onRemove} title="Remove component">
            ✕
          </button>
        )}
      </header>
      <div className="comp-body">
        {component.type === 'image' && (
          <figure className="comp-figure">
            {component.src ? (
              <img className="comp-image" src={component.src} alt={title} />
            ) : (
              <div className="comp-missing">No image selected</div>
            )}
            {caption && <figcaption className="comp-caption">{caption}</figcaption>}
          </figure>
        )}

        {component.type === 'link' && (
          <div className="comp-link-row">
            {component.href ? (
              <a
                className="comp-link"
                href={component.href}
                target="_blank"
                rel="noreferrer noopener"
                title={component.href}
              >
                {title} ↗
              </a>
            ) : (
              <span className="comp-missing">No target selected</span>
            )}
            {caption && <p className="comp-caption">{caption}</p>}
          </div>
        )}

        {component.type === 'button' && (
          <div className="comp-button-row">
            <button
              className={`comp-action ${component.primary ? 'primary' : ''}`}
              disabled={!component.action}
              onClick={() => component.action && onAction(component.action)}
            >
              {title}
            </button>
            {editing && <span className="comp-action-hint">{actionSummary(component.action, pages)}</span>}
            {!editing && caption && <span className="comp-caption">{caption}</span>}
          </div>
        )}
      </div>
    </section>
  );
}

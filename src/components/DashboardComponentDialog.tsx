import { useState } from 'react';
import type { DashboardAction, Page, PageComponent, SideTab } from '../lib/types';
import {
  ACTION_LABELS,
  COMPONENT_LABELS,
  DEFAULT_COMPONENT_HEIGHTS,
  PANEL_LABELS,
  actionSummary,
  componentHeight,
  newComponentId,
  validateComponent,
} from '../lib/dashboard';

const SIDE_TABS: SideTab[] = ['filters', 'data', 'details', 'stats', 'process', 'whatif', 'alerts'];
const ACTION_KINDS: DashboardAction['kind'][] = [
  'go-to-page',
  'page-step',
  'show-panel',
  'clear-marking',
  'reset-filters',
  'set-parameter',
];
const WIDTHS = [2, 3, 4, 6, 8, 12];

type Props = {
  pages: Page[];
  initial?: PageComponent;
  onSave: (component: PageComponent) => void;
  onClose: () => void;
};

function draftFor(pages: Page[], initial?: PageComponent): PageComponent {
  if (initial) return { ...initial };
  return {
    id: newComponentId(),
    type: 'image',
    title: 'Image',
    src: '',
    text: '',
    width: 4,
    height: DEFAULT_COMPONENT_HEIGHTS.image,
    action: { kind: 'go-to-page', pageId: pages[0]?.id ?? '' },
  };
}

export default function DashboardComponentDialog({ pages, initial, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<PageComponent>(() => draftFor(pages, initial));
  const [error, setError] = useState('');

  const set = (patch: Partial<PageComponent>) => setDraft((current) => ({ ...current, ...patch }));
  const action: DashboardAction =
    draft.action ?? { kind: 'go-to-page', pageId: pages[0]?.id ?? '' };
  const setAction = (next: DashboardAction) => set({ action: next });

  const errors = validateComponent(draft, pages);

  const pickType = (type: PageComponent['type']) => {
    setDraft((current) => {
      const next: PageComponent = { ...current, type };
      if (type === 'image' && !current.title) next.title = 'Image';
      if (type === 'link' && (!current.title || current.title === 'Image')) next.title = 'Link';
      if (type === 'button' && (!current.title || current.title === 'Image' || current.title === 'Link')) {
        next.title = 'Action';
      }
      if (type === 'embed' && (!current.title || current.title === 'Image' || current.title === 'Link')) {
        next.title = 'Embedded page';
      }
      if (type === 'button' && !current.text) next.text = '';
      if (type !== current.type) next.height = DEFAULT_COMPONENT_HEIGHTS[type];
      return next;
    });
  };

  const pickImageFile = (file: File) => {
    if (file.size > 2_000_000) {
      setError('Choose an image under 2 MB so it can be stored in the analysis document.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError('');
      set({ src: String(reader.result ?? '') });
    };
    reader.onerror = () => setError('The image could not be read.');
    reader.readAsDataURL(file);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <span>{initial ? `${COMPONENT_LABELS[initial.type]} properties` : 'Add dashboard component'}</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="type-grid comp-type-grid">
            {(['image', 'link', 'button', 'embed'] as const).map((type) => (
              <button
                key={type}
                className={`type-btn ${draft.type === type ? 'active' : ''}`}
                onClick={() => pickType(type)}
              >
                <span className="type-name">{COMPONENT_LABELS[type]}</span>
                <span className="type-group">dashboard component</span>
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field">
              <span>{draft.type === 'button' ? 'Button label' : 'Title'}</span>
              <input
                value={draft.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder={draft.type === 'button' ? 'Next page' : 'Header text'}
              />
            </label>
            <label className="field">
              <span>Width (grid columns)</span>
              <select value={draft.width ?? 4} onChange={(e) => set({ width: Number(e.target.value) })}>
                {WIDTHS.map((width) => (
                  <option key={width} value={width}>{width} / 12</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Height (px)</span>
              <input
                type="number"
                min={60}
                max={600}
                step={20}
                value={draft.height ?? componentHeight(draft)}
                onChange={(e) => set({ height: Number(e.target.value) })}
              />
            </label>
          </div>

          {draft.type === 'image' && (
            <>
              <label className="field">
                <span>Image URL or local file</span>
                <input
                  value={draft.src ?? ''}
                  onChange={(e) => set({ src: e.target.value })}
                  placeholder="https://… or choose a file"
                />
              </label>
              <label className="tbtn file-btn">
                Choose image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) pickImageFile(file);
                  }}
                />
              </label>
              <label className="field">
                <span>Caption</span>
                <input value={draft.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="Optional caption" />
              </label>
            </>
          )}

          {draft.type === 'link' && (
            <>
              <label className="field">
                <span>Target URL</span>
                <input
                  value={draft.href ?? ''}
                  onChange={(e) => set({ href: e.target.value })}
                  placeholder="https://example.com/analysis"
                />
              </label>
              <label className="field">
                <span>Description</span>
                <input value={draft.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="Optional description" />
              </label>
              <p className="muted small">Links open in a new tab and never receive data from the analysis.</p>
            </>
          )}

          {draft.type === 'embed' && (
            <>
              <label className="field">
                <span>Page URL</span>
                <input
                  value={draft.href ?? ''}
                  onChange={(e) => set({ href: e.target.value })}
                  placeholder="https://example.com/dashboard"
                />
              </label>
              <label className="field">
                <span>Note</span>
                <input
                  value={draft.text ?? ''}
                  onChange={(e) => set({ text: e.target.value })}
                  placeholder="Shown before the page is loaded"
                />
              </label>
              <p className="muted small">
                The page is not requested until a reader chooses Load. It runs sandboxed, without access to this
                analysis, and no analysis data is sent to it.
              </p>
            </>
          )}

          {draft.type === 'button' && (
            <>
              <div className="field-grid">
                <label className="field">
                  <span>Action</span>
                  <select
                    value={action.kind}
                    onChange={(e) =>
                      setAction(
                        e.target.value === 'go-to-page'
                          ? { kind: 'go-to-page', pageId: pages[0]?.id ?? '' }
                          : e.target.value === 'page-step'
                            ? { kind: 'page-step', delta: 1 }
                            : e.target.value === 'show-panel'
                              ? { kind: 'show-panel', panel: 'details' }
                              : e.target.value === 'set-parameter'
                                ? { kind: 'set-parameter', name: 'param1', value: '' }
                                : { kind: e.target.value as 'clear-marking' | 'reset-filters' }
                      )
                    }
                  >
                    {ACTION_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{ACTION_LABELS[kind]}</option>
                    ))}
                  </select>
                </label>

                {action.kind === 'go-to-page' && (
                  <label className="field">
                    <span>Page</span>
                    <select
                      value={action.pageId}
                      onChange={(e) => setAction({ kind: 'go-to-page', pageId: e.target.value })}
                    >
                      {pages.map((page) => (
                        <option key={page.id} value={page.id}>{page.title}</option>
                      ))}
                    </select>
                  </label>
                )}

                {action.kind === 'page-step' && (
                  <label className="field">
                    <span>Direction</span>
                    <select
                      value={String(action.delta)}
                      onChange={(e) =>
                        setAction({ kind: 'page-step', delta: Number(e.target.value) > 0 ? 1 : -1 })
                      }
                    >
                      <option value="1">Next page</option>
                      <option value="-1">Previous page</option>
                    </select>
                  </label>
                )}

                {action.kind === 'show-panel' && (
                  <label className="field">
                    <span>Panel</span>
                    <select
                      value={action.panel}
                      onChange={(e) => setAction({ kind: 'show-panel', panel: e.target.value as SideTab })}
                    >
                      {SIDE_TABS.map((panel) => (
                        <option key={panel} value={panel}>{PANEL_LABELS[panel]}</option>
                      ))}
                    </select>
                  </label>
                )}

                {action.kind === 'set-parameter' && (
                  <>
                    <label className="field">
                      <span>Parameter</span>
                      <input
                        value={action.name}
                        onChange={(e) => setAction({ kind: 'set-parameter', name: e.target.value, value: action.value })}
                        placeholder="Region"
                      />
                    </label>
                    <label className="field">
                      <span>Value</span>
                      <input
                        value={action.value}
                        onChange={(e) => setAction({ kind: 'set-parameter', name: action.name, value: e.target.value })}
                        placeholder="West"
                      />
                    </label>
                  </>
                )}
              </div>

              <div className="options-row">
                <label>
                  <input type="checkbox" checked={!!draft.primary} onChange={(e) => set({ primary: e.target.checked })} /> Primary action
                </label>
                <span className="muted small">{actionSummary(action, pages)}</span>
              </div>
              <label className="field">
                <span>Caption</span>
                <input value={draft.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="Optional caption" />
              </label>
            </>
          )}

          <p className="muted small">
            Text areas, titles, captions and button labels can use document parameters, e.g. <code>{'{{param1}}'}</code>.
          </p>

          {error && <div className="dialog-error">{error}</div>}
          {!!errors.length && (
            <div className="dialog-warn">
              {errors.map((message) => (
                <div key={message}>{message}</div>
              ))}
            </div>
          )}
        </div>
        <div className="modal-foot">
          <span className="muted">Stored in the analysis document</span>
          <button className="tbtn" onClick={onClose}>Cancel</button>
          <button
            className="tbtn primary"
            disabled={!!errors.length}
            onClick={() =>
              onSave({
                ...draft,
                title: draft.title.trim() || COMPONENT_LABELS[draft.type],
                text: (draft.text ?? '').trim() || undefined,
                height: componentHeight(draft),
              })
            }
          >
            {initial ? 'Apply' : 'Add component'}
          </button>
        </div>
      </div>
    </div>
  );
}

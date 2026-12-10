import { useEffect, useRef } from 'react';
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  PALETTE_INFO,
  THEMES,
  paletteColors,
  type AccentName,
  type Appearance,
  type ThemeName,
} from '../lib/appearance';
import type { SeriesPaletteName } from '../lib/colors';

type Props = {
  appearance: Appearance;
  onChange: (appearance: Appearance) => void;
  onClose: () => void;
};

const PALETTE_NAMES = Object.keys(PALETTE_INFO) as SeriesPaletteName[];
const ACCENT_NAMES = Object.keys(ACCENTS) as AccentName[];

export default function AppearanceDialog({ appearance, onChange, onClose }: Props) {
  const panel = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Focus the first control once. Re-focusing on every change would move the
  // caret away from the option the reader just chose.
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('input, button, select')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const set = (patch: Partial<Appearance>) => onChange({ ...appearance, ...patch });

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="modal appearance-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="appearance-title"
        ref={panel}
      >
        <div className="modal-head">
          <span id="appearance-title">Appearance</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close appearance">✕</button>
        </div>

        <div className="modal-body">
          <p className="muted small appearance-intro">
            These settings belong to this browser profile. They do not change the analysis document, and nothing is
            uploaded.
          </p>

          <fieldset className="appearance-section">
            <legend>Theme</legend>
            <div className="appearance-grid">
              {THEMES.map((theme) => (
                <label
                  key={theme.name}
                  className={`appearance-option ${appearance.theme === theme.name ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="appearance-theme"
                    value={theme.name}
                    checked={appearance.theme === theme.name}
                    onChange={() => set({ theme: theme.name as ThemeName })}
                  />
                  <span>
                    <strong>{theme.label}</strong>
                    <span>{theme.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="appearance-section">
            <legend>Color scheme for charts</legend>
            <div className="appearance-grid">
              {PALETTE_NAMES.map((name) => (
                <label
                  key={name}
                  className={`appearance-option ${appearance.palette === name ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="appearance-palette"
                    value={name}
                    checked={appearance.palette === name}
                    onChange={() => set({ palette: name })}
                  />
                  <span>
                    <strong>{PALETTE_INFO[name].label}</strong>
                    <span>{PALETTE_INFO[name].description}</span>
                    <span className="appearance-swatches" aria-hidden>
                      {paletteColors(name).slice(0, 8).map((color) => (
                        <i key={color} style={{ background: color }} />
                      ))}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="appearance-section">
            <legend>Accent color</legend>
            <div className="accent-row">
              {ACCENT_NAMES.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`accent-swatch ${appearance.accent === name ? 'selected' : ''}`}
                  style={{ background: ACCENTS[name].accent }}
                  onClick={() => set({ accent: name })}
                  aria-pressed={appearance.accent === name}
                  aria-label={`${ACCENTS[name].label} accent`}
                  title={ACCENTS[name].label}
                />
              ))}
            </div>
          </fieldset>

          <label className="appearance-motion">
            <input
              type="checkbox"
              checked={appearance.reducedMotion}
              onChange={(event) => set({ reducedMotion: event.target.checked })}
            />
            <span>
              <strong>Reduce motion</strong>
              <span className="muted small">
                Turn off interface animations. Your operating system setting is also respected.
              </span>
            </span>
          </label>
        </div>

        <div className="modal-foot">
          <span className="muted">Stored in this browser</span>
          <button className="tbtn" onClick={() => onChange({ ...DEFAULT_APPEARANCE })}>Reset</button>
          <button className="tbtn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import {
  ABOUT_CAPABILITIES,
  APP_VERSION,
  STATUS_LABELS,
  platformLabel,
  runtimeSummary,
  type DesktopInfo,
} from '../lib/desktop';

type Props = {
  info: DesktopInfo | null;
  onClose: () => void;
};

/**
 * Reports the installed build, the native shell versions and the eight
 * desktop capabilities this release covers. It is the in-app copy of
 * docs/desktop-application.md, so a reader can check the build without
 * leaving the app.
 */
export default function AboutDialog({ info, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal about" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <div className="modal-head">
          <span id="about-title">About this build</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close about">
            ✕
          </button>
        </div>
        <div className="modal-body">
          <h3>Asteron {APP_VERSION}</h3>
          <p className="about-runtime">{platformLabel(info)}</p>
          <p className="about-runtime">{runtimeSummary(info)}</p>
          <p>
            Open-source, local-first visual analytics. Data, pages, filters and settings stay on this machine. There is
            no account, telemetry or upload path.
          </p>
          <h4>Desktop application</h4>
          <ul className="about-capabilities">
            {ABOUT_CAPABILITIES.map((entry) => (
              <li key={entry.name}>
                <span className="about-cap-name">{entry.name}</span>
                <span className={`about-status ${entry.status}`}>{STATUS_LABELS[entry.status]}</span>
                <span className="about-cap-detail">{entry.detail}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Extension support follows the installed build. The chart registry is the extension seam; the Mods SDK is not
            shipped. Python, R and enterprise R need the external analysis service described in
            docs/analysis-service.md.
          </p>
        </div>
        <div className="modal-foot">
          <button className="tbtn primary" onClick={onClose} ref={closeRef}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

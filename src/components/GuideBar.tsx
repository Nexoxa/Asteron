import { useEffect, useRef } from 'react';
import { guideMove, guideProgress, type GuideStep } from '../lib/guide';

type Props = {
  steps: GuideStep[];
  index: number;
  onGo: (index: number) => void;
  onClose: () => void;
};

export default function GuideBar({ steps, index, onGo, onClose }: Props) {
  const bar = useRef<HTMLDivElement | null>(null);
  const count = steps.length;
  const current = Math.min(Math.max(0, index), Math.max(0, count - 1));
  const step = steps[current];
  const last = current >= count - 1;

  useEffect(() => {
    bar.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!step) return null;

  return (
    <div
      className="guide-bar"
      role="region"
      aria-label="Guided tour"
      tabIndex={-1}
      ref={bar}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          if (!last) onGo(guideMove(current, 1, count));
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          if (current > 0) onGo(guideMove(current, -1, count));
        }
      }}
    >
      <span className="guide-badge">Guide</span>
      <div className="guide-text">
        <strong>{step.title}</strong>
        <span title={step.detail}>{step.detail}</span>
      </div>
      <span className="guide-progress">{guideProgress(current, count)}</span>
      <button className="tbtn" onClick={() => onGo(guideMove(current, -1, count))} disabled={current === 0}>
        Previous
      </button>
      {last ? (
        <button className="tbtn primary" onClick={onClose}>Finish</button>
      ) : (
        <button className="tbtn primary" onClick={() => onGo(guideMove(current, 1, count))}>Next</button>
      )}
      <button className="icon-btn" onClick={onClose} aria-label="Exit guide" title="Exit guide (Esc)">✕</button>
    </div>
  );
}

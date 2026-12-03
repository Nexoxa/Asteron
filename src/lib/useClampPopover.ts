import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Popovers anchored with `right: 0` hang outside the window when their button
 * sits near the left edge (the toolbar wraps onto a second row). Measuring the
 * panel when it opens and pinning it at fixed, in-viewport coordinates keeps
 * every entry reachable.
 */
export function useClampPopover(open: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }
    const margin = 8;
    const place = () => {
      const el = ref.current;
      const anchor = el?.parentElement;
      if (!el || !anchor) return;
      const box = anchor.getBoundingClientRect();
      const width = el.offsetWidth || 292;
      const height = el.offsetHeight || 0;
      const left = Math.max(margin, Math.min(window.innerWidth - width - margin, box.left));
      const top = Math.max(margin, Math.min(window.innerHeight - height - margin, box.bottom + 4));
      setStyle({
        position: 'fixed',
        left: Math.round(left),
        top: Math.round(top),
        right: 'auto',
        maxHeight: Math.max(180, window.innerHeight - top - margin),
        overflowY: 'auto',
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  return { ref, style: style ?? undefined };
}

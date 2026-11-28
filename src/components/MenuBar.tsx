import { useEffect, useRef, useState } from 'react';

type Item = { label?: string; action?: () => void; separator?: boolean; hint?: string };
export type MenuDef = { label: string; items: Item[] };

export default function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  return (
    <div className="menubar" ref={ref}>
      {menus.map((m) => (
        <div className="menu" key={m.label}>
          <button
            className={`menu-title ${open === m.label ? 'open' : ''}`}
            onClick={() => setOpen(open === m.label ? null : m.label)}
            onMouseEnter={() => open && setOpen(m.label)}
          >
            {m.label}
          </button>
          {open === m.label && (
            <div className="menu-pop">
              {m.items.map((it, i) =>
                it.separator ? (
                  <div className="menu-sep" key={`sep-${i}`} />
                ) : (
                  <button
                    key={it.label}
                    className="menu-item"
                    onClick={() => {
                      setOpen(null);
                      it.action?.();
                    }}
                  >
                    <span>{it.label}</span>
                    {it.hint && <span className="menu-hint">{it.hint}</span>}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

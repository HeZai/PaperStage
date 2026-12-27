import { useEffect, useRef, useState } from 'react';
import { BookHeadphones, ChevronDown, Check, Hand, Sparkles } from 'lucide-react';
import { isTurning, useReaderStore } from '../store/useReaderStore.ts';

const modes = [
  { id: 'auto-read', icon: BookHeadphones, name: 'Auto-Read' },
  { id: 'point-and-read', icon: Hand, name: 'Point & Read' },
  { id: 'interactive-task', icon: Sparkles, name: 'Play & Explore' },
] as const;

export function ModeChooser() {
  const mode = useReaderStore((s) => s.readingMode);
  const busy = useReaderStore(isTurning);
  const setMode = useReaderStore((s) => s.setReadingMode);
  const supported = useReaderStore((s) => s.manifest.supportedModes);
  const active = modes.find((m) => m.id === mode)!;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    if (busy) {
      setOpen(false);
      return;
    }
    // Touch browsers do not always focus the button being tapped.
    const dismiss = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [busy, open]);
  return (
    <div
      className="modes"
      ref={menu}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          setOpen(false);
          trigger.current?.focus();
          e.stopPropagation();
          return;
        }
        const direction = ['ArrowRight', 'ArrowDown'].includes(e.key)
          ? 1
          : ['ArrowLeft', 'ArrowUp'].includes(e.key)
            ? -1
            : 0;
        if (!direction) return;
        // Prevent the reader's arrow shortcut from turning the whole page.
        e.preventDefault();
        e.stopPropagation();
        const choices = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('nav button'));
        const here = choices.indexOf(e.target as HTMLButtonElement);
        const index =
          here < 0
            ? direction > 0
              ? 0
              : choices.length - 1
            : (here + direction + choices.length) % choices.length;
        choices[index]?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="paper-button"
        disabled={busy}
        aria-label="Reading modes"
        title={active.name}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <active.icon />
        <span>{active.name}</span>
        <ChevronDown size={15} />
      </button>
      {open && !busy && (
        <nav aria-label="Reading modes" className="popover">
          {modes
            .filter((m) => supported.includes(m.id))
            .map((m) => (
              <button
                type="button"
                key={m.id}
                data-testid={`mode-${m.id}`}
                aria-pressed={m.id === mode}
                onClick={() => {
                  setMode(m.id);
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                <m.icon />
                {m.name} {m.id === mode && <Check size={18} />}
              </button>
            ))}
        </nav>
      )}
    </div>
  );
}

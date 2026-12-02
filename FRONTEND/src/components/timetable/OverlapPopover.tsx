import { useEffect, useRef, useState } from 'react';
import type { OverlapGroup } from '../../domain/blocks';
import { describeSlots } from '../../domain/format';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';

/** The 「+N」 button of an overlap group and its list of every course there; keyboard: Tab to it, Enter opens, Esc closes. */
export function OverlapPopover({ group }: { group: OverlapGroup }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const openModal = useUiStore((s) => s.openModal);
  const unschedule = useScheduleStore((s) => s.unschedule);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const rect = button.current?.getBoundingClientRect();
    if (rect) {
      const width = 288;
      setPos({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) });
    }
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        data-testid="schedule-more"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`這個時段共 ${group.courses.length} 門課，還有 ${group.hidden} 門未顯示`}
        onClick={() => setOpen((v) => !v)}
        className="z-20 m-1 self-start justify-self-end rounded-full bg-slate-900/85 px-1.5 text-[10px] font-semibold leading-4 text-white shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-white/90 dark:text-slate-900"
        style={{ gridColumn: group.day + 1, gridRow: group.startIdx + 2 }}
      >
        +{group.hidden}
      </button>
      {open && pos && (
        <div
          ref={panel}
          role="dialog"
          aria-label="這個時段的課程"
          className="fixed z-50 w-72 animate-popIn rounded-2xl border border-black/[0.08] bg-white/95 p-2 shadow-2xl backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#1C1C1E]/95"
          style={{ top: pos.top, left: pos.left }}
        >
          <div className="px-2 pb-1.5 pt-1 text-xs font-semibold text-slate-600 dark:text-neutral-400">這個時段的 {group.courses.length} 門課</div>
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {group.courses.map((c) => (
              <li key={c.id} className="rounded-xl px-2 py-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.05]">
                <div className="flex items-start gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.name}</div>
                    <div className="truncate text-[11px] tabular-nums text-slate-600 dark:text-neutral-400">
                      {c.code} · {describeSlots(c)}
                    </div>
                  </div>
                  {group.overlapping.includes(c.id) && (
                    <span className="mt-0.5 shrink-0 rounded-md bg-amber-500/15 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">重疊</span>
                  )}
                </div>
                <div className="mt-1 flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      close(false);
                      openModal({ kind: 'detail', courseId: c.id });
                    }}
                    className="rounded-lg px-2 py-0.5 text-xs text-blue-700 hover:bg-blue-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300"
                  >
                    課程資訊
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unschedule(c.id);
                      if (group.courses.length <= 2) close();
                    }}
                    className="rounded-lg px-2 py-0.5 text-xs text-rose-600 hover:bg-rose-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-400"
                  >
                    移出課表
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

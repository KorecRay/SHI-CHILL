import { useState } from 'react';
import { allowDrop, endDrag, readDrop, startDrag } from '../../hooks/dragPayload';
import { useCourses } from '../../hooks/useCourses';
import { useDragActive } from '../../hooks/useDragActive';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { GlassPanel } from '../ui/GlassPanel';
import { ChevronDownIcon, TrashIcon, XIcon } from '../ui/icons';

export function HoldingArea() {
  const holdingIds = useScheduleStore((s) => s.holdingIds);
  const hold = useScheduleStore((s) => s.hold);
  const remove = useScheduleStore((s) => s.remove);
  const clearHolding = useScheduleStore((s) => s.clearHolding);
  const openModal = useUiStore((s) => s.openModal);
  const editMode = useUiStore((s) => s.editMode);
  const drag = useDragActive();
  const held = useCourses(holdingIds);
  const accepting = editMode && drag !== null && drag.from !== 'dock';
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  );
  const expanded = !collapsed || accepting;

  return (
    <GlassPanel
      data-testid="dock"
      onDragOver={(e) => editMode && allowDrop(e)}
      onDrop={(e) => {
        const p = readDrop(e);
        if (editMode && p && p.from !== 'dock') hold(p.courseId);
      }}
      className={`mt-3 shrink-0 rounded-3xl px-4 pt-2 transition-shadow ${expanded ? 'pb-3' : 'pb-2'} ${accepting ? 'ring-2 ring-blue-500/40' : ''}`}
    >
      <div className="flex h-9 items-center justify-between">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? '收合暫存區' : '展開暫存區'}
          className="flex items-center gap-1.5 text-sm font-medium tabular-nums transition hover:opacity-80"
        >
          <ChevronDownIcon className={`text-base text-slate-500 transition-transform dark:text-slate-400 ${expanded ? '' : '-rotate-90'}`} />
          <span>暫存 {held.length} 門課</span>
        </button>
        <button
          type="button"
          onClick={clearHolding}
          disabled={held.length === 0}
          title="清空暫存"
          aria-label="清空暫存"
          className="text-base text-slate-600 dark:text-slate-400 transition hover:text-rose-500 disabled:opacity-30 disabled:hover:text-slate-600 dark:disabled:hover:text-slate-400"
        >
          <TrashIcon />
        </button>
      </div>
      {expanded && (
        <div className="flex gap-2 overflow-x-auto">
          {held.map((c) => (
            <div
              key={c.id}
              draggable={editMode}
              onDragStart={(e) => startDrag(e, { courseId: c.id, from: 'dock' })}
              onDragEnd={endDrag}
              onClick={() => openModal({ kind: 'detail', courseId: c.id })}
              data-testid="dock-card"
              className="group relative h-[4.25rem] w-36 shrink-0 cursor-pointer rounded-2xl border border-amber-600/25 bg-amber-500/15 p-2.5"
            >
              <div className="truncate text-sm font-semibold">{c.name}</div>
              <div className="truncate text-xs tabular-nums text-slate-700 dark:text-neutral-400">
                {c.credits} 學分 · {c.teacher}
              </div>
              <button
                type="button"
                aria-label={`移除 ${c.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(c.id);
                }}
                className="absolute right-1 top-1 hidden rounded-full bg-black/10 p-0.5 text-xs group-hover:block dark:bg-white/20"
              >
                <XIcon />
              </button>
            </div>
          ))}
          <div
            className={`flex h-[4.25rem] min-w-[9rem] flex-1 items-center justify-center rounded-2xl border border-dashed text-xs transition-colors ${
              accepting
                ? 'border-blue-500/60 bg-blue-500/5 text-blue-500'
                : 'border-slate-400/70 text-slate-600 dark:text-slate-400 dark:border-neutral-700'
            }`}
          >
            拖曳至此暫存
          </div>
        </div>
      )}
    </GlassPanel>
  );
}

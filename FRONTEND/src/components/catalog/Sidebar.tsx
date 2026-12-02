import { allowDrop, readDrop } from '../../hooks/dragPayload';
import { useDragActive } from '../../hooks/useDragActive';
import { useScheduleStore } from '../../stores/scheduleStore';
import { GlassPanel } from '../ui/GlassPanel';
import { SearchFilterBar } from './SearchFilterBar';
import { VirtualCourseList } from './VirtualCourseList';

export function Sidebar() {
  const remove = useScheduleStore((s) => s.remove);
  const drag = useDragActive();
  const removable = drag !== null && drag.from !== 'catalog';

  return (
    <GlassPanel
      className={`relative flex min-h-0 w-full flex-col rounded-3xl !bg-white/90 !backdrop-blur-2xl transition dark:!bg-neutral-900/60 ${
        removable ? 'ring-2 ring-rose-500/50' : ''
      }`}
      onDragOver={allowDrop}
      onDrop={(e) => {
        const p = readDrop(e);
        if (p && p.from !== 'catalog') remove(p.courseId);
      }}
    >
      <div className="flex h-14 shrink-0 items-center px-4">
        <h2 className="text-lg font-semibold tracking-tight">課程庫</h2>
      </div>
      <SearchFilterBar />
      <VirtualCourseList />
      {removable && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-3xl bg-rose-500/10 text-sm font-medium text-rose-500">
          放開以移除課程
        </div>
      )}
    </GlassPanel>
  );
}

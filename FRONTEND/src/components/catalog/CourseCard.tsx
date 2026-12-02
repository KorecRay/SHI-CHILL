import { classify } from '../../domain/credits';
import { describeLocations, describeSlots } from '../../domain/format';
import { RATING_AXES, formatScore } from '../../domain/ratings';
import type { Course } from '../../domain/types';
import { endDrag, startDrag } from '../../hooks/dragPayload';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { CategoryBadge } from '../ui/Badge';
import { CheckCircleIcon } from '../ui/icons';

export function CourseCard({ course }: { course: Course }) {
  const majorDept = useScheduleStore((s) => s.majorDept);
  const scheduled = useScheduleStore((s) => s.scheduledIds.includes(course.id));
  const held = useScheduleStore((s) => s.holdingIds.includes(course.id));
  const editMode = useUiStore((s) => s.editMode);
  const openModal = useUiStore((s) => s.openModal);
  const { rating } = course;

  return (
    <div
      draggable={editMode}
      onDragStart={(e) => startDrag(e, { courseId: course.id, from: 'catalog' })}
      onDragEnd={endDrag}
      onClick={() => openModal({ kind: 'detail', courseId: course.id })}
      data-testid="course-card"
      className={`relative cursor-grab rounded-2xl border border-slate-900/[0.12] bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-slate-900/20 hover:shadow-md active:cursor-grabbing dark:border-white/[0.06] dark:bg-neutral-800/80 dark:hover:border-white/[0.12] ${
        scheduled ? 'opacity-40 grayscale-[30%]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold tracking-tight">{course.name}</div>
          <div className="mt-0.5 truncate text-xs text-slate-700 dark:text-neutral-400">
            {course.code} · {course.teacher || '未定'} · <span className="tabular-nums">{course.credits}</span> 學分
          </div>
        </div>
        {scheduled && <CheckCircleIcon className="mt-0.5 shrink-0 text-lg text-emerald-500" aria-label="已排課" />}
        {held && !scheduled && <span className="shrink-0 rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400">暫存</span>}
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <CategoryBadge category={classify(course, majorDept)} />
        <span className="truncate text-xs text-slate-600 dark:text-slate-400">{course.dept}</span>
      </div>
      <div className="mt-1.5 truncate text-xs tabular-nums text-slate-700 dark:text-neutral-400">
        {describeSlots(course)}
        {describeLocations(course) && <span className="text-slate-600 dark:text-slate-400"> · {describeLocations(course)}</span>}
      </div>
      {rating && (
        <div className="mt-1 truncate text-xs tabular-nums text-slate-700 dark:text-neutral-400" data-testid="course-rating">
          {RATING_AXES.map(({ key, label }) => `${label} ${formatScore(rating[key])}`).join(' · ')}
        </div>
      )}
    </div>
  );
}

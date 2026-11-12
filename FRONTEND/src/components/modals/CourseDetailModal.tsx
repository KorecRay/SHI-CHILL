import { classify } from '../../domain/credits';
import { describeSlots } from '../../domain/format';
import { dayLabel } from '../../domain/periods';
import { RATING_AXES, formatScore, scorePercent } from '../../domain/ratings';
import type { CourseRating } from '../../domain/types';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { Button } from '../ui/Button';
import { CategoryBadge } from '../ui/Badge';
import { Modal } from './Modal';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-24 shrink-0 text-slate-700 dark:text-neutral-400">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{value || '—'}</dd>
    </div>
  );
}

function RatingBars({ rating }: { rating: CourseRating }) {
  return (
    <section aria-label="課程評分" className="mb-4">
      <h3 className="mb-2 text-sm font-semibold">課程評分</h3>
      <div className="space-y-2">
        {RATING_AXES.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-3 text-sm">
            <span className="w-20 shrink-0 text-slate-700 dark:text-neutral-400">{label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/10">
              <div className="h-full rounded-full bg-blue-500" style={{ width: `${scorePercent(rating[key])}%` }} />
            </div>
            <span className="w-8 shrink-0 text-right tabular-nums">{formatScore(rating[key])}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">模擬資料，僅供參考</p>
    </section>
  );
}

const display = (v: unknown): string =>
  v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);

export function CourseDetailModal({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const course = useCatalogStore((s) => s.courseById[courseId]);
  const majorDept = useScheduleStore((s) => s.majorDept);
  const scheduled = useScheduleStore((s) => s.scheduledIds.includes(courseId));
  const held = useScheduleStore((s) => s.holdingIds.includes(courseId));
  const { schedule, hold, unschedule, remove } = useScheduleStore.getState();

  if (!course) {
    return (
      <Modal title="課程詳情" onClose={onClose}>
        <p className="text-sm text-slate-700 dark:text-slate-500">找不到這門課的資料。</p>
      </Modal>
    );
  }

  const act = (fn: (id: string) => void) => () => {
    onClose();
    fn(course.id);
  };

  return (
    <Modal
      title={course.name}
      onClose={onClose}
      widthClass="max-w-lg"
      footer={
        <>
          {(scheduled || held) && (
            <Button variant="danger" onClick={act(remove)}>
              移除
            </Button>
          )}
          {scheduled && <Button onClick={act(unschedule)}>移至暫存</Button>}
          {!scheduled && !held && <Button onClick={act(hold)}>暫存</Button>}
          {!scheduled && (
            <Button variant="primary" onClick={act(schedule)}>
              排入課表
            </Button>
          )}
        </>
      }
    >
      <div className="mb-3 flex items-center gap-2">
        <CategoryBadge category={classify(course, majorDept)} />
        {scheduled && <span className="text-xs text-emerald-500">已排入課表</span>}
        {held && <span className="text-xs text-amber-500">暫存中</span>}
      </div>
      {course.rating && <RatingBars rating={course.rating} />}
      <dl className="divide-y divide-black/5 dark:divide-white/10">
        <Row label="課號" value={course.code} />
        <Row label="開課系所" value={course.dept} />
        <Row label="授課教師" value={course.teacher} />
        <Row label="學分" value={String(course.credits)} />
        <Row label="課程類別" value={course.type} />
        <Row label="上課時間" value={describeSlots(course)} />
        {course.timeSlots.map((s, i) => (
          <Row key={i} label={i === 0 ? '節次與教室' : ''} value={`週${dayLabel(s.day)} 第 ${s.period} 節　${s.location}`} />
        ))}
        {Object.entries(course.raw ?? {}).map(([k, v]) => (
          <Row key={k} label={k} value={display(v)} />
        ))}
      </dl>
    </Modal>
  );
}

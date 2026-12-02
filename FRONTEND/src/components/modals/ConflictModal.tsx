import { describeSlots } from '../../domain/format';
import type { Course } from '../../domain/types';
import { useScheduleStore } from '../../stores/scheduleStore';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

function Line({ course, tone }: { course: Course; tone: string }) {
  return (
    <div className={`rounded-2xl p-3 ${tone}`}>
      <div className="font-semibold">{course.name}</div>
      <div className="text-xs tabular-nums opacity-70">
        {course.code} · {describeSlots(course)}
      </div>
    </div>
  );
}

export function ConflictModal() {
  const pending = useScheduleStore((s) => s.pendingConflict);
  const resolve = useScheduleStore((s) => s.resolveConflict);
  if (!pending) return null;

  return (
    <Modal
      title="衝堂警告"
      onClose={() => resolve('cancel')}
      footer={
        <>
          <Button onClick={() => resolve('cancel')}>取消</Button>
          <Button onClick={() => resolve('both')}>兩門都排（重疊）</Button>
          <Button variant="primary" onClick={() => resolve('override')}>
            覆蓋
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-700 dark:text-neutral-400">
        <span className="font-medium text-slate-900 dark:text-white">{pending.course.name}</span> 的上課時間與以下課程重疊。
        選擇「覆蓋」會把衝突課程移到暫存區；「兩門都排」會保留兩門，選課時依優先順序（先搶先贏 &gt; 體育 &gt; 通識）處理。
      </p>
      <div className="space-y-2">
        <Line course={pending.course} tone="bg-blue-500/10 text-blue-900 dark:text-blue-100" />
        <div className="text-center text-xs text-slate-600 dark:text-slate-400">與</div>
        {pending.conflicts.map((c) => (
          <Line key={c.id} course={c} tone="bg-rose-500/10 text-rose-900 dark:text-rose-100" />
        ))}
      </div>
    </Modal>
  );
}

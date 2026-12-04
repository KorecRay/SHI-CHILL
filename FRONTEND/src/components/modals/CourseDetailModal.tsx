import { useCallback, useEffect, useRef, useState } from 'react';
import { getLiveSeats, isLotterySeats } from '../../api/enroll';
import { useCooldownRefresh } from '../../hooks/useCooldownRefresh';
import { classify } from '../../domain/credits';
import type { Course } from '../../domain/types';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { Badge, CategoryBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { SpinnerIcon } from '../ui/icons';
import { Enrollment, FactGrid, KeyFacts, Notes, RatingBars, Schedule, Section, type SeatView } from './CourseDetailSections';
import { Modal } from './Modal';

// raw fields that get their own place in the layout; everything else lands in 其他資訊.
const SHOWN_ELSEWHERE = new Set(['英文名稱', '系所代碼', '必／選', '全／半', '全英語', '地點時間', '限修人數', '選修人數', '授權碼人數', '限修條件', '備註']);
const SPAN_LABEL: Record<string, string> = { 全: '全年課', 半: '半年課' };

const text = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v).trim());
const count = (v: unknown): number | undefined => {
  const n = Number(text(v));
  return text(v) !== '' && Number.isFinite(n) ? n : undefined;
};
const splitNotes = (v: unknown) =>
  text(v)
    .split('◎')
    .map((s) => s.trim())
    .filter(Boolean);

function details(course: Course) {
  const raw = course.raw ?? {};
  return {
    englishName: text(raw['英文名稱']),
    deptCode: text(raw['系所代碼']) || undefined,
    span: SPAN_LABEL[text(raw['全／半'])],
    englishTaught: text(raw['全英語']) === '是',
    limit: count(raw['限修人數']),
    authCodes: count(raw['授權碼人數']),
    notes: [...splitNotes(raw['限修條件']), ...splitNotes(raw['備註'])],
    other: [
      ['課號', course.code] as [string, string],
      ...Object.entries(raw)
        .filter(([k]) => !SHOWN_ELSEWHERE.has(k))
        .map(([k, v]): [string, string] => [k, text(v)]),
    ].filter(([, v]) => v !== ''),
  };
}

/**
 * Live seats for one course: read once when the modal opens, then only when the user presses refresh (with a
 * cooldown). A late answer for a previous course is dropped by the seq check.
 */
function useLiveSeats(semester: string, courseId: string) {
  const [state, setState] = useState<{ seats: SeatView; loading: boolean }>({ seats: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    let seats: SeatView = 'unavailable';
    try {
      const live = (await getLiveSeats(semester, [courseId])).find((x) => x.courseId === courseId);
      if (live) {
        seats = isLotterySeats(live)
          ? { kind: 'lottery', entries: live.lotteryEntries, capacity: live.capacity }
          : { kind: 'fcfs', taken: live.taken, capacity: live.capacity };
      }
    } catch {
      seats = 'unavailable';
    }
    if (mine === seq.current) setState({ seats, loading: false });
  }, [semester, courseId]);
  useEffect(() => {
    setState({ seats: null, loading: true });
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  return { ...state, refresh: load };
}

export function CourseDetailModal({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const course = useCatalogStore((s) => s.courseById[courseId]);
  const majorDept = useScheduleStore((s) => s.majorDept);
  const scheduled = useScheduleStore((s) => s.scheduledIds.includes(courseId));
  const held = useScheduleStore((s) => s.holdingIds.includes(courseId));
  const semester = useScheduleStore((s) => s.semester);
  const live = useLiveSeats(semester, courseId);
  const refresh = useCooldownRefresh();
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
  const d = details(course);
  const category = classify(course, majorDept);

  return (
    <Modal
      title={course.name}
      onClose={onClose}
      widthClass="max-w-xl"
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
      {d.englishName && <p className="-mt-3 mb-3 text-sm text-slate-600 dark:text-neutral-400">{d.englishName}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <CategoryBadge category={category} />
        {course.type && course.type !== category && <Badge className="bg-black/[0.05] text-slate-700 dark:bg-white/10 dark:text-neutral-300">{course.type}</Badge>}
        {d.span && <Badge className="bg-black/[0.05] text-slate-700 dark:bg-white/10 dark:text-neutral-300">{d.span}</Badge>}
        {d.englishTaught && <Badge className="bg-sky-500/10 text-sky-700 dark:text-sky-300">全英語</Badge>}
        {scheduled && <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">已排入課表</Badge>}
        {held && <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400">暫存中</Badge>}
      </div>

      <KeyFacts course={course} deptCode={d.deptCode} />

      <Section title="上課時間與地點">
        <Schedule course={course} />
      </Section>

      <Section
        title="修課人數"
        aside={
          <button
            type="button"
            disabled={live.loading || refresh.secondsLeft > 0}
            onClick={() => {
              refresh.arm();
              void live.refresh();
            }}
            className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600 disabled:cursor-default disabled:hover:text-slate-500 dark:text-neutral-400"
          >
            {live.loading ? <SpinnerIcon aria-label="更新中" className="animate-spin text-[13px]" /> : null}
            {refresh.secondsLeft > 0 ? `${refresh.secondsLeft} 秒後可重新整理` : '重新整理'}
          </button>
        }
      >
        <Enrollment seats={live.seats} limit={d.limit} authCodes={d.authCodes} />
      </Section>

      {d.notes.length > 0 && (
        <Section title="修課須知">
          <Notes items={d.notes} />
        </Section>
      )}

      {d.other.length > 0 && (
        <Section title="其他資訊">
          <FactGrid entries={d.other} />
        </Section>
      )}

      {course.rating && (
        <Section title="課程評分">
          <RatingBars rating={course.rating} />
        </Section>
      )}
    </Modal>
  );
}

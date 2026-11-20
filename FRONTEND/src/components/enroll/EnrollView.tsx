import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getEnrollStatus, submitEnroll } from '../../api/enroll';
import { ApiError } from '../../api/client';
import {
  PHASE_VIEW,
  STATUS_VIEW,
  STRATEGY_LABEL,
  isFullForMe,
  rowStatus,
  seatsLeft,
  type EnrollCourseStatus,
  type EnrollPhase,
  type EnrollResult,
  type EnrollStatus,
} from '../../domain/enroll';
import { useCourses } from '../../hooks/useCourses';
import { useAuthStore } from '../../stores/authStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { flushNow, useSyncStatus } from '../../stores/syncEngine';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { ResetIcon, SpinnerIcon } from '../ui/icons';

const MUTED = 'text-slate-600 dark:text-neutral-400';
const NOT_SYNCED = '課表還沒存到伺服器，請稍後再送出。';

const message = (e: unknown) =>
  e instanceof ApiError && e.status === 503 ? '伺服器忙碌，這次沒有處理到，請重新送出。' : e instanceof Error ? e.message : '發生錯誤，請再試一次。';

function PhaseBanner({ phase }: { phase: EnrollPhase }) {
  const view = PHASE_VIEW[phase];
  return (
    <div role="status" className={`rounded-2xl border px-4 py-3 ${view.banner}`}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className={`h-2 w-2 shrink-0 rounded-full ${view.dot}`} />
        {view.label}
      </div>
      <p className="mt-1 text-xs leading-relaxed opacity-90">{view.rule}</p>
    </div>
  );
}

function Quota({ c, outcome }: { c: EnrollCourseStatus; outcome: EnrollCourseStatus['outcome'] }) {
  if (c.strategy === 'lottery') return <span>名額 不限</span>;
  if (c.strategy !== 'fcfs') return <span>名額 —</span>;
  return (
    <span>
      名額 {c.taken} / {c.capacity}
      {isFullForMe(c, outcome) ? (
        <span className="ml-1.5 font-medium text-rose-600 dark:text-rose-400">已滿</span>
      ) : (
        <span className="ml-1.5 text-[11px]">剩 {seatsLeft(c)}</span>
      )}
    </span>
  );
}

function CourseRows({ courses, results }: { courses: EnrollCourseStatus[]; results: Record<string, EnrollResult> }) {
  const ids = useMemo(() => courses.map((c) => c.courseId), [courses]);
  const known = useCourses(ids);
  const byId = useMemo(() => Object.fromEntries(known.map((c) => [c.id, c])), [known]);

  return (
    <div className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08]">
      <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {courses.map((c) => {
          const course = byId[c.courseId];
          const result = results[c.courseId];
          const outcome = result?.outcome ?? c.outcome;
          const status = STATUS_VIEW[rowStatus(outcome)];
          return (
            <li key={c.courseId} data-testid="enroll-row" className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{course?.name || result?.name || c.courseId}</div>
                <div className={`mt-0.5 flex flex-wrap gap-x-3 text-xs tabular-nums ${MUTED}`}>
                  <span>{course?.code ?? c.courseId}</span>
                  <span>{c.strategy ? STRATEGY_LABEL[c.strategy] : '—'}</span>
                  <Quota c={c} outcome={outcome} />
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
                {status.note && <span className={`text-[11px] ${MUTED}`}>{status.note}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EnrollView() {
  const user = useAuthStore((s) => s.user);
  const semester = useScheduleStore((s) => s.semester);
  const openModal = useUiStore((s) => s.openModal);

  const [status, setStatus] = useState<EnrollStatus | null>(null);
  const [results, setResults] = useState<Record<string, EnrollResult>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const loadSeq = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const next = await getEnrollStatus(semester);
      if (seq === loadSeq.current) setStatus(next);
    } catch (e) {
      if (seq === loadSeq.current) setError(message(e));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [semester]);

  useEffect(() => {
    setStatus(null);
    setResults({});
    setError(null);
    if (user) void refresh();
  }, [user, refresh]);

  const submit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      // The Worker enrols from the saved schedule, so push any local edits first.
      await flushNow();
      if (useSyncStatus.getState().status !== 'saved') throw new Error(NOT_SYNCED);
      const res = await submitEnroll(semester);
      setResults(Object.fromEntries(res.results.map((r) => [r.courseId, r])));
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">請先登入才能選課</p>
        <p className={`text-xs ${MUTED}`}>選課會送出你存在帳號裡的課表。</p>
        <Button variant="primary" onClick={() => openModal({ kind: 'auth' })}>
          登入
        </Button>
      </div>
    );
  }

  const phase = status?.phase ?? 'closed';
  const courses = status?.courses ?? [];
  const submittedBefore = courses.some((c) => c.outcome !== null) || Object.keys(results).length > 0;

  return (
    <div data-testid="enroll-view" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-1">
      {status ? <PhaseBanner phase={phase} /> : <div className={`rounded-2xl px-4 py-3 text-sm ${MUTED}`}>{loading ? '讀取選課狀態…' : ''}</div>}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          className="min-w-[8rem]"
          disabled={!status || phase === 'closed' || submitting || courses.length === 0}
          aria-busy={submitting}
          onClick={() => void submit()}
        >
          {submitting && <SpinnerIcon className="animate-spin" />}
          {submitting ? '送出中…' : submittedBefore ? '重新送出' : '送出選課'}
        </Button>
        <Button variant="ghost" disabled={loading || submitting} onClick={() => void refresh()}>
          <ResetIcon className={loading ? 'animate-spin' : ''} />
          重新整理
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      {status && courses.length === 0 && <p className={`px-1 text-sm ${MUTED}`}>課表裡還沒有課，先到「排課」把課排進課表。</p>}
      {courses.length > 0 && <CourseRows courses={courses} results={results} />}
    </div>
  );
}

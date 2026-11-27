import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { getEnrollResults } from '../../api/enroll';
import { PHASE_VIEW, RESULT_VIEW, type EnrollResultRow, type EnrollResults } from '../../domain/enroll';
import { useAuthStore } from '../../stores/authStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { ResetIcon } from '../ui/icons';

const MUTED = 'text-slate-600 dark:text-neutral-400';

const message = (e: unknown) =>
  e instanceof ApiError && e.status === 503 ? '伺服器忙碌，請稍後再試。' : e instanceof Error ? e.message : '發生錯誤，請再試一次。';

/** 2026-11-25 14:03 in local time. */
const formatDrawn = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function ResultList({ title, rows, empty }: { title: string; rows: EnrollResultRow[]; empty: string }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="px-1 text-sm font-semibold">
        {title}
        <span className={`ml-1.5 text-xs font-normal ${MUTED}`}>{rows.length} 門</span>
      </h3>
      {rows.length === 0 ? (
        <p className={`px-1 text-xs ${MUTED}`}>{empty}</p>
      ) : (
        <ul className="divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-black/[0.06] dark:divide-white/[0.06] dark:border-white/[0.08]">
          {rows.map((r) => {
            const view = RESULT_VIEW[r.outcome];
            return (
              <li key={r.courseId} data-testid="result-row" data-outcome={r.outcome} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.name || r.courseId}</div>
                  <div className={`mt-0.5 text-xs tabular-nums ${MUTED}`}>{[r.code, r.courseId].filter(Boolean).join(' · ')}</div>
                </div>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${view.tone}`}>{view.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function EnrollResultView() {
  const user = useAuthStore((s) => s.user);
  const semester = useScheduleStore((s) => s.semester);
  const openModal = useUiStore((s) => s.openModal);
  const [data, setData] = useState<EnrollResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getEnrollResults(semester);
      if (mine === seq.current) setData(next);
    } catch (e) {
      if (mine === seq.current) setError(message(e));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [semester]);

  // Fetched once each time this tab opens (the view mounts), and again on 重新整理.
  useEffect(() => {
    setData(null);
    if (user) void load();
  }, [user, load]);

  if (!user) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">登入後才能看選課結果</p>
        <Button variant="primary" onClick={() => openModal({ kind: 'auth' })}>
          登入
        </Button>
      </div>
    );
  }

  const fcfs = data?.items.filter((r) => r.kind === 'fcfs') ?? [];
  const lottery = data?.items.filter((r) => r.kind === 'lottery') ?? [];

  return (
    <div data-testid="enroll-results" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
        <div className="min-w-0">
          <div className="text-sm font-semibold">選課結果</div>
          <div className={`mt-0.5 text-xs ${MUTED}`}>
            {data ? (
              <>
                {PHASE_VIEW[data.phase].label} · {data.drawnAt ? `抽籤已於 ${formatDrawn(data.drawnAt)} 開獎` : '抽籤尚未開獎'}
              </>
            ) : loading ? (
              '讀取中…'
            ) : (
              ''
            )}
          </div>
        </div>
        <Button variant="ghost" disabled={loading} onClick={() => void load()}>
          <ResetIcon className={loading ? 'animate-spin' : ''} />
          重新整理
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      {data && (
        <>
          <ResultList title="先搶先贏" rows={fcfs} empty="沒有搶到的課。" />
          <ResultList title="抽籤" rows={lottery} empty="沒有登記抽籤的課。" />
        </>
      )}
    </div>
  );
}

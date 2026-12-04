import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { useCooldownRefresh } from '../../hooks/useCooldownRefresh';
import { ResetIcon } from '../../components/ui/icons';
import { adminApi, type Overview } from '../api';
import { formatTime } from '../csv';
import { formatCount, loadItems } from '../format';
import { PHASE_NAME } from '../phases';
import { useAdminStore } from '../store';
import { CARD, ErrorNote, Loading, MUTED, PageTitle, Stat } from '../ui';

const REFRESH_COOLDOWN_MS = 10_000;

export function OverviewPage() {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const next = await adminApi.overview(semester);
      if (mine !== seq.current) return;
      setData(next);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (e) {
      if (mine === seq.current) setError(handleError(e));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [semester, handleError]);

  // Loads once on entry; after that only the refresh button reads again. A late answer after leaving is dropped by seq.
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  const { secondsLeft, arm } = useCooldownRefresh(REFRESH_COOLDOWN_MS);

  const draw = data?.lottery ?? null;

  return (
    <>
      <PageTitle
        title="總覽"
        aside={
          <div className="flex items-center gap-2">
            {updatedAt && <span className={`text-[11px] tabular-nums ${MUTED}`}>更新於 {formatTime(updatedAt).slice(11)}</span>}
            <Button
              variant="ghost"
              disabled={loading || secondsLeft > 0}
              onClick={() => {
                arm();
                void load();
              }}
            >
              <ResetIcon className={loading ? 'animate-spin' : ''} />
              {secondsLeft > 0 ? `${secondsLeft} 秒後可重新整理` : '重新整理'}
            </Button>
          </div>
        }
      />
      <ErrorNote message={error} />
      {!data && loading && <Loading />}
      {data && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
            <div className={`${CARD} px-5 py-4`}>
              <div className={`text-xs ${MUTED}`}>目前階段 · {semester}</div>
              <div data-testid="overview-phase" className="mt-1 text-3xl font-semibold tracking-tight">
                {PHASE_NAME[data.phase]}
              </div>
              <div data-testid="overview-lottery" className="mt-2 text-sm">
                {draw ? (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    已開獎 {formatTime(draw.drawnAt) || ''}
                  </span>
                ) : (
                  <span className={MUTED}>抽籤未開獎</span>
                )}
              </div>
            </div>
            <Stat label="送出冷卻" value={data.cooldownMinutes === 0 ? '不限' : `${data.cooldownMinutes} 分`} />
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
            <Stat label="已送出人數" value={formatCount(data.submittedUsers)} />
            <Stat label="先搶座位" value={formatCount(data.seats)} />
            <Stat label="抽籤登記" value={formatCount(data.lotteryEntries)} sub={`${formatCount(data.lotteryCourses)} 門課`} />
          </div>

          <section aria-label="負載" className={`${CARD} px-4 py-3`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">負載</h2>
              <span className={`text-[11px] ${MUTED}`}>伺服器重啟後歸零</span>
            </div>
            <dl className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
              {loadItems(data.load).map((i) => (
                <div key={i.label}>
                  <dt className={`text-xs ${MUTED}`}>{i.label}</dt>
                  <dd className="mt-0.5 text-lg font-semibold tabular-nums">{i.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { ENROLL_PHASES, type EnrollPhase } from '../../domain/enroll';
import { adminApi } from '../api';
import { PHASE_HINT, PHASE_NAME } from '../phases';
import { useAdminStore } from '../store';
import { CARD, ConfirmDialog, ErrorNote, Loading, MUTED, PageTitle } from '../ui';

/** Phases the server does not accept yet; PUT /phase answers 400 for them. */
const LOCKED: ReadonlySet<EnrollPhase> = new Set(['phase2']);

export function PhasePage() {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [phase, setPhase] = useState<EnrollPhase | null>(null);
  const [target, setTarget] = useState<EnrollPhase | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The server refused phase1 because a draw exists; offer the way out instead of only the message. */
  const [needsUndo, setNeedsUndo] = useState(false);
  const setPage = useAdminStore((s) => s.setPage);

  const load = useCallback(async () => {
    try {
      setPhase((await adminApi.overview(semester)).phase);
    } catch (e) {
      setError(handleError(e));
    }
  }, [semester, handleError]);

  useEffect(() => void load(), [load]);

  const apply = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    setNeedsUndo(false);
    try {
      setPhase(await adminApi.setPhase(semester, target));
      setTarget(null);
    } catch (e) {
      setError(handleError(e));
      setNeedsUndo(e instanceof ApiError && e.status === 409 && target === 'phase1');
      setTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageTitle title="選課階段" aside={<span className={`text-xs ${MUTED}`}>{semester}</span>} />
      <ErrorNote message={error} />
      {needsUndo && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className={MUTED}>抽籤已開獎，要回到第一階段請到抽籤池按「還原」。</span>
          <Button variant="primary" onClick={() => setPage('lottery')}>
            前往抽籤池還原
          </Button>
        </div>
      )}
      {!phase && !error && <Loading />}
      {phase && (
        <div className="grid gap-3 sm:grid-cols-2">
          {ENROLL_PHASES.map((p) => {
            const active = p === phase;
            const locked = LOCKED.has(p);
            return (
              <button
                key={p}
                type="button"
                data-testid={`phase-${p}`}
                aria-pressed={active}
                aria-disabled={locked || undefined}
                disabled={active || locked || busy}
                onClick={() => setTarget(p)}
                className={`${CARD} px-5 py-4 text-left transition ${
                  active
                    ? '!border-blue-500/60 !bg-blue-500/10 ring-2 ring-blue-500/30'
                    : locked
                      ? 'opacity-50'
                      : 'hover:border-blue-500/30 hover:bg-white dark:hover:bg-neutral-800'
                } disabled:cursor-default`}
              >
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${active ? 'bg-blue-500' : 'bg-slate-300 dark:bg-neutral-600'}`} />
                  <span className="text-base font-semibold">{PHASE_NAME[p]}</span>
                  {active && <span className="ml-auto text-xs font-medium text-blue-700 dark:text-blue-300">目前</span>}
                  {locked && !active && <span className={`ml-auto rounded-md bg-black/[0.05] px-1.5 py-0.5 text-[11px] dark:bg-white/10 ${MUTED}`}>尚未開放</span>}
                </div>
                <p className={`mt-1.5 text-xs ${MUTED}`}>{PHASE_HINT[p]}</p>
              </button>
            );
          })}
        </div>
      )}
      {target && (
        <ConfirmDialog
          title="切換選課階段"
          message={
            <>
              確定切換到<strong className="mx-1">{PHASE_NAME[target]}</strong>？所有學生立即生效。
            </>
          }
          confirmLabel="確定切換"
          busy={busy}
          onCancel={() => setTarget(null)}
          onConfirm={() => void apply()}
        />
      )}
    </>
  );
}

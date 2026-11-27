import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { EnrollPhase } from '../../domain/enroll';
import { adminApi, type LotteryDraw } from '../api';
import { formatTime } from '../csv';
import { formatCount } from '../format';
import { PHASE_NAME } from '../phases';
import { useAdminStore } from '../store';
import { CARD, ConfirmDialog, ErrorNote, MUTED } from '../ui';

type Pending = 'draw' | 'undo' | null;

/** Draw only during the lottery phase and only once; undo deletes the results and returns to phase 1. */
export function LotteryDrawPanel({ onChange }: { onChange: () => void }) {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [phase, setPhase] = useState<EnrollPhase | null>(null);
  const [draw, setDraw] = useState<LotteryDraw | null | undefined>(undefined);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [overview, current] = await Promise.all([adminApi.overview(semester), adminApi.lottery(semester)]);
      setPhase(overview.phase);
      setDraw(current);
    } catch (e) {
      setError(handleError(e));
    }
  }, [semester, handleError]);

  useEffect(() => void load(), [load]);

  const run = async () => {
    const action = pending;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (action === 'draw') {
        const result = await adminApi.draw(semester);
        setNotice(`已開獎：${formatCount(result.courses)} 門課、中籤 ${formatCount(result.winners)} / ${formatCount(result.entries)} 人`);
      } else if (action === 'undo') {
        const deleted = await adminApi.undoDraw(semester);
        setNotice(`已還原：刪除 ${formatCount(deleted)} 筆抽籤結果，階段已切回第一階段`);
      }
    } catch (e) {
      setError(handleError(e));
    } finally {
      setBusy(false);
      setPending(null);
      await load();
      onChange();
    }
  };

  const loaded = draw !== undefined && phase !== null;
  const canDraw = loaded && phase === 'lottery' && draw === null;

  return (
    <section aria-label="開獎" data-testid="lottery-draw" className={`${CARD} mb-4 space-y-2 px-4 py-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">開獎</h2>
          <p className={`mt-0.5 text-xs ${MUTED}`}>
            {!loaded
              ? '讀取中…'
              : draw
                ? `已開獎 ${formatTime(draw.drawnAt)} · ${formatCount(draw.courses)} 門課 · 中籤 ${formatCount(draw.winners)} / ${formatCount(draw.entries)} 人`
                : phase === 'lottery'
                  ? '目前是抽籤期間，可以開獎。'
                  : `目前是${PHASE_NAME[phase]}，要先切到抽籤期間才能開獎。`}
          </p>
        </div>
        <div className="flex gap-2">
          {draw ? (
            <Button variant="danger" disabled={busy} onClick={() => setPending('undo')}>
              還原
            </Button>
          ) : (
            <Button variant="primary" disabled={!canDraw || busy} onClick={() => setPending('draw')}>
              開獎
            </Button>
          )}
        </div>
      </div>
      {notice && <p className="text-xs text-emerald-700 dark:text-emerald-400">{notice}</p>}
      <ErrorNote message={error} />
      {pending === 'draw' && (
        <ConfirmDialog
          title="開獎"
          message="確定開獎？會依每門課的名額隨機抽出中籤學生，學生的結果頁會立即顯示。開獎後要重來必須先還原。"
          confirmLabel="確定開獎"
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={() => void run()}
        />
      )}
      {pending === 'undo' && (
        <ConfirmDialog
          title="還原抽籤"
          message="會刪除所有抽籤結果並回到第一階段（不論有沒有結果，階段都會切回第一階段）。學生的抽籤登記會保留，之後可以重新開獎。確定還原？"
          confirmLabel="確定還原"
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={() => void run()}
        />
      )}
    </section>
  );
}

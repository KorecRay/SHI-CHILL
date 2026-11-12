import { useEffect } from 'react';
import { dismissSyncNotice, useSyncStatus } from '../../stores/syncEngine';
import { InfoIcon, XIcon } from '../ui/icons';

const AUTO_DISMISS_MS = 8000;

export function SyncNotice() {
  const notice = useSyncStatus((s) => s.notice);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismissSyncNotice, AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [notice]);

  if (!notice) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center px-4">
      <div
        role="alert"
        data-testid="sync-notice"
        className="pointer-events-auto flex max-w-md animate-popIn items-start gap-2.5 rounded-2xl border border-amber-500/20 bg-white/90 px-4 py-3 text-sm shadow-xl backdrop-blur-2xl dark:bg-neutral-900/90"
      >
        <span className="mt-0.5 shrink-0 text-amber-500">
          <InfoIcon />
        </span>
        <p className="min-w-0 flex-1 leading-relaxed">{notice}</p>
        <button
          type="button"
          onClick={dismissSyncNotice}
          aria-label="關閉提示"
          className="shrink-0 rounded-full p-0.5 text-slate-600 dark:text-slate-400 transition hover:bg-black/5 hover:text-slate-900 dark:hover:text-slate-600 dark:hover:bg-white/10"
        >
          <XIcon />
        </button>
      </div>
    </div>
  );
}

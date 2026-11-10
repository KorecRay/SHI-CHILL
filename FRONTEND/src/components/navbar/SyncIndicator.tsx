import type { ReactNode } from 'react';
import { retrySync, useSyncStatus, type SyncStatus } from '../../stores/syncEngine';
import { CheckCircleIcon, CloudIcon, SpinnerIcon } from '../ui/icons';

const VIEW: Record<SyncStatus, { label: string; tone: string; icon: ReactNode }> = {
    local: { label: '本機儲存', tone: 'text-slate-500 dark:text-neutral-400', icon: <CloudIcon /> },
    saved: { label: '已儲存', tone: 'text-emerald-500', icon: <CheckCircleIcon /> },
    pending: { label: '待儲存…', tone: 'text-amber-500', icon: <CloudIcon /> },
    saving: { label: '儲存中…', tone: 'text-blue-500', icon: <SpinnerIcon className="animate-spin" /> },
    error: { label: '儲存失敗，點擊重試', tone: 'text-rose-500', icon: <CloudIcon /> },
};

export function SyncIndicator() {
    const status = useSyncStatus((s) => s.status);
    const v = VIEW[status];
    return (
        <button
            type="button"
            onClick={status === 'error' ? retrySync : undefined}
            aria-live="polite"
            title={v.label}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium ${v.tone} ${status === 'error' ? 'hover:bg-rose-500/10' : 'cursor-default'
                }`}
        >
            <span className="text-base">{v.icon}</span>
            <span className="hidden sm:inline">{v.label}</span>
        </button>
    );
}

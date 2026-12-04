import type { ReactNode } from 'react';
import { retrySync, saveNow, useSyncStatus, type SyncStatus } from '../../stores/syncEngine';
import { useUiStore } from '../../stores/uiStore';
import { CheckCircleIcon, CloudIcon, SpinnerIcon } from '../ui/icons';

const VIEW: Record<SyncStatus, { label: string; tone: string; icon: ReactNode }> = {
    local: { label: '本機儲存', tone: 'cursor-default text-slate-700 dark:text-neutral-400', icon: <CloudIcon /> },
    saved: { label: '已儲存', tone: 'cursor-default text-slate-500 dark:text-neutral-400', icon: <CheckCircleIcon /> },
    pending: {
        label: '儲存',
        tone: 'bg-blue-600 text-white shadow-sm hover:bg-blue-500 active:scale-95',
        icon: <span className="block h-1.5 w-1.5 rounded-full bg-amber-300" />,
    },
    saving: { label: '儲存中…', tone: 'cursor-default text-blue-500', icon: <SpinnerIcon className="animate-spin" /> },
    error: { label: '儲存失敗，點擊重試', tone: 'text-rose-500 hover:bg-rose-500/10', icon: <CloudIcon /> },
};

export function SyncIndicator() {
    const status = useSyncStatus((s) => s.status);
    const openModal = useUiStore((s) => s.openModal);
    const v = VIEW[status];

    const onClick = async () => {
        if (status === 'error') return retrySync();
        if (status !== 'pending') return;
        if ((await saveNow()) === 'cooldown') openModal({ kind: 'saveCooldown' });
    };

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={status === 'saved' || status === 'saving' || status === 'local'}
            aria-live="polite"
            title={status === 'pending' ? '有未儲存的修改，按下儲存到雲端' : v.label}
            data-testid="save-button"
            className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium transition sm:gap-1.5 sm:px-3 ${v.tone}`}
        >
            <span className="flex text-base">{v.icon}</span>
            <span className={status === 'pending' ? '' : 'hidden sm:inline'}>{v.label}</span>
        </button>
    );
}

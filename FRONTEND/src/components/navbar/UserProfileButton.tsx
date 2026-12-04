import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/authStore';
import { flushNow } from '../../stores/syncEngine';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { LogoutIcon, UserIcon } from '../ui/icons';

export function UserProfileButton() {
    const user = useAuthStore((s) => s.user);
    const logout = useAuthStore((s) => s.logout);
    const openModal = useUiStore((s) => s.openModal);
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const close = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [open]);

    if (!user) {
        return (
            <Button variant="primary" className="!px-2.5 !py-1.5 sm:!px-4" onClick={() => openModal({ kind: 'auth' })}>
                <UserIcon />
                <span className="hidden sm:inline">登入</span>
            </Button>
        );
    }

    const onLogout = async () => {
        setOpen(false);
        await flushNow();
        await logout();
    };

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex h-8 items-center gap-2 rounded-full bg-black/5 pl-1 pr-1 text-sm dark:bg-white/10 sm:pr-3"
            >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                    {(user?.name ?? '?').slice(0, 1)}
                </span>
                <span className="hidden max-w-[6rem] truncate sm:inline">{user?.name}</span>
            </button>
            {open && (
                <div className="absolute right-0 top-10 z-50 w-56 animate-popIn rounded-2xl border border-black/[0.06] bg-white p-3 shadow-xl dark:border-white/10 dark:bg-[#2C2C2E]">
                    <div className="px-1 pb-2">
                        <div className="font-semibold">{user?.name}</div>
                        <div data-testid="profile-student-id" className="text-xs tabular-nums text-slate-700 dark:text-neutral-300">
                            學號 {user?.studentId || '尚未設定'}
                        </div>
                        <div className="truncate text-xs text-slate-700 dark:text-neutral-400">{user?.email}</div>
                        <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{user?.majorDept}</div>
                    </div>
                    <Button variant="danger" className="w-full" onClick={onLogout}>
                        <LogoutIcon />
                        登出
                    </Button>
                </div>
            )}
        </div>
    );
}

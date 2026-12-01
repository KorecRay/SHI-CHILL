import { useEffect, useState, type FormEvent } from 'react';
import { ThemeToggle } from '../components/navbar/ThemeToggle';
import { Button } from '../components/ui/Button';
import { GlassPanel } from '../components/ui/GlassPanel';
import { LogoutIcon } from '../components/ui/icons';
import { AuditPage } from './pages/AuditPage';
import { OverviewPage } from './pages/OverviewPage';
import { PhasePage } from './pages/PhasePage';
import { RosterPage } from './pages/RosterPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentPage } from './pages/StudentPage';
import { ADMIN_PAGES, PAGE_LABEL, useAdminStore, type AdminPage } from './store';
import { ErrorNote, FIELD, Loading, MUTED } from './ui';

function LoginScreen() {
  const login = useAdminStore((s) => s.login);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <GlassPanel className="w-full max-w-sm rounded-3xl p-6">
        <div className="mb-5">
          <div className="text-lg font-semibold tracking-tight">
            SHI-<span className="text-blue-600 dark:text-blue-400">CHILL</span> 管理後台
          </div>
          <p className={`mt-1 text-xs ${MUTED}`}>管理員帳號與學生帳號分開。</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input className={`${FIELD} w-full py-2.5`} placeholder="帳號" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          <input
            className={`${FIELD} w-full py-2.5`}
            type="password"
            placeholder="密碼"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <ErrorNote message={error} />
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? '登入中…' : '登入'}
          </Button>
        </form>
      </GlassPanel>
    </div>
  );
}

const PAGES: Record<AdminPage, () => JSX.Element> = {
  overview: () => <OverviewPage />,
  phase: () => <PhasePage />,
  fcfs: () => <RosterPage kind="fcfs" />,
  lottery: () => <RosterPage kind="lottery" />,
  student: () => <StudentPage />,
  settings: () => <SettingsPage />,
  audit: () => <AuditPage />,
};

function Shell() {
  const admin = useAdminStore((s) => s.admin);
  const page = useAdminStore((s) => s.page);
  const setPage = useAdminStore((s) => s.setPage);
  const logout = useAdminStore((s) => s.logout);

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-3 p-3 md:flex-row md:p-4">
      <GlassPanel className="flex shrink-0 flex-col gap-3 rounded-3xl p-3 md:sticky md:top-4 md:h-[calc(100vh-2rem)] md:w-52">
        <div className="flex items-center justify-between gap-2 px-2 pt-1">
          <div className="text-base font-semibold tracking-tight">
            SHI-<span className="text-blue-600 dark:text-blue-400">CHILL</span>
            <span className={`ml-1.5 text-xs font-normal ${MUTED}`}>管理</span>
          </div>
          <ThemeToggle />
        </div>
        <nav aria-label="管理功能" className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {ADMIN_PAGES.map((p) => (
            <button
              key={p}
              type="button"
              aria-current={p === page ? 'page' : undefined}
              onClick={() => setPage(p)}
              className={`shrink-0 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                p === page
                  ? 'bg-blue-500/10 font-medium text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-black/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              {PAGE_LABEL[p]}
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden items-center justify-between gap-2 border-t border-black/[0.06] px-2 pt-3 dark:border-white/[0.08] md:flex">
          <span className={`truncate text-xs ${MUTED}`}>{admin?.username}</span>
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => void logout()}>
            <LogoutIcon />
            登出
          </Button>
        </div>
      </GlassPanel>
      <GlassPanel className="min-w-0 flex-1 rounded-3xl p-4 md:p-6">
        {PAGES[page]()}
        <div className="mt-6 flex justify-end md:hidden">
          <Button variant="ghost" className="text-xs" onClick={() => void logout()}>
            <LogoutIcon />
            登出 {admin?.username}
          </Button>
        </div>
      </GlassPanel>
    </div>
  );
}

export function AdminApp() {
  const admin = useAdminStore((s) => s.admin);
  const check = useAdminStore((s) => s.check);

  useEffect(() => void check(), [check]);
  useEffect(() => {
    document.title = admin ? `${PAGE_LABEL[useAdminStore.getState().page]} · SHI-CHILL 管理後台` : 'SHI-CHILL 管理後台';
  });

  if (admin === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading label="確認登入狀態…" />
      </div>
    );
  }
  return admin ? <Shell /> : <LoginScreen />;
}

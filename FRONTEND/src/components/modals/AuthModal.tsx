import { useEffect, useState, type FormEvent } from 'react';
import { isStudentId } from '../../api/auth';
import { useAuthStore } from '../../stores/authStore';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { Button } from '../ui/Button';
import { ChevronDownIcon } from '../ui/icons';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Modal } from './Modal';

const FIELD =
    'w-full rounded-xl border border-slate-900/[0.10] bg-slate-900/[0.05] px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-white/[0.08] dark:bg-white/[0.08]';

export function AuthModal({ onClose }: { onClose: () => void }) {
    const login = useAuthStore((s) => s.login);
    const register = useAuthStore((s) => s.register);
    const depts = useCatalogStore((s) => s.depts);
    const loadDepts = useCatalogStore((s) => s.loadDepts);
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [majorDept, setMajorDept] = useState('');
    const [studentId, setStudentId] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (depts.length === 0) {
            void loadDepts();
        }
    }, [depts.length, loadDepts]);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (mode === 'register' && !isStudentId(studentId)) {
            setError('學號格式錯誤，例如 41547002S');
            return;
        }
        if (mode === 'register' && !majorDept) {
            setError('請選擇主修系所');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            if (mode === 'login') await login(email, password);
            else {
                await register({ email, password, name, majorDept, studentId });
                useScheduleStore.getState().setMajorDept(majorDept);
            }
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : '發生未知錯誤');
            setBusy(false);
        }
    };

    return (
        <Modal title={mode === 'login' ? '登入' : '建立帳號'} onClose={onClose}>
            <form onSubmit={submit} className="space-y-3">
                <SegmentedControl
                    options={[
                        { key: 'login', label: '登入' },
                        { key: 'register', label: '註冊' },
                    ]}
                    value={mode}
                    onChange={(k) => {
                        setMode(k === 'register' ? 'register' : 'login');
                        setError(null);
                    }}
                />
                {mode === 'register' && (
                    <>
                        <input className={FIELD} placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} required />
                        <div>
                            <input
                                className={`${FIELD} uppercase placeholder:normal-case`}
                                placeholder="學號"
                                aria-label="學號"
                                aria-describedby="student-id-hint"
                                autoComplete="off"
                                spellCheck={false}
                                maxLength={9}
                                value={studentId}
                                onChange={(e) => setStudentId(e.target.value)}
                                aria-invalid={studentId !== '' && !isStudentId(studentId)}
                                required
                            />
                            <p
                                id="student-id-hint"
                                className={`mt-1 px-1 text-xs ${studentId !== '' && !isStudentId(studentId) ? 'text-rose-500' : 'text-slate-600 dark:text-slate-400'}`}
                            >
                                例 41547002S（學制＋入學年＋系所＋流水號＋字母）
                            </p>
                        </div>
                    </>
                )}
                <input
                    className={FIELD}
                    type="email"
                    placeholder="Email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                />
                <input
                    className={FIELD}
                    type="password"
                    placeholder="密碼"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                />
                {mode === 'register' && (
                    <div className="relative">
                        <select
                            className={`${FIELD} pr-8 ${!majorDept ? 'text-slate-600 dark:text-neutral-500' : ''}`}
                            value={majorDept}
                            onChange={(e) => setMajorDept(e.target.value)}
                            aria-label="主修系所"
                            required
                        >
                            <option value="" disabled className="text-slate-600 dark:text-neutral-500">
                                請選擇主修系所
                            </option>
                            {depts.map((d) => (
                                <option key={d} value={d} className="bg-white text-slate-900 dark:bg-neutral-800 dark:text-neutral-100">
                                    {d}
                                </option>
                            ))}
                        </select>
                        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400" />
                    </div>
                )}
                {error && <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-500">{error}</div>}
                <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                    {busy ? '處理中…' : mode === 'login' ? '登入' : '註冊'}
                </Button>
                <p className="text-center text-xs text-slate-600 dark:text-slate-400">未登入時課表只會存在這個瀏覽器。</p>
            </form>
        </Modal>
    );
}

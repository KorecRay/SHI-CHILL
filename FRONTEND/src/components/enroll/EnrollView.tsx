import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CooldownError, getEnrollStatus, submitEnroll } from '../../api/enroll';
import { ApiError } from '../../api/client';
import {
    OVERLAP_PRIORITY_NOTE,
    PHASE_VIEW,
    groupOverlaps,
    cooldownLeft,
    formatCooldown,
    isOpenPhase,
    STATUS_VIEW,
    STRATEGY_LABEL,
    diffEnrollment,
    isFullForMe,
    rowStatus,
    seatsLeft,
    type EnrollPhase,
    type EnrollResult,
    type EnrollRow,
    type EnrollStatus,
} from '../../domain/enroll';
import type { Course } from '../../domain/types';
import { useCourses } from '../../hooks/useCourses';
import { useAuthStore } from '../../stores/authStore';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { flushNow, useSyncStatus } from '../../stores/syncEngine';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { ResetIcon, SpinnerIcon } from '../ui/icons';

const MUTED = 'text-slate-600 dark:text-neutral-400';
const NOT_SYNCED = '請稍後再送出。';
const ADD_TONE = 'text-emerald-700 dark:text-emerald-400';
const DROP_TONE = 'text-rose-700 dark:text-rose-400';

const message = (e: unknown) =>
    e instanceof ApiError && e.status === 503 ? '伺服器忙碌，請重新送出。' : e instanceof Error ? e.message : '發生錯誤，請再試一次。';

function PhaseBanner({ phase }: { phase: EnrollPhase }) {
    const view = PHASE_VIEW[phase];
    return (
        <div role="status" className={`rounded-2xl border px-4 py-3 ${view.banner}`}>
            <div className="flex items-center gap-2 text-sm font-semibold">
                <span className={`h-2 w-2 shrink-0 rounded-full ${view.dot}`} />
                {view.label}
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{view.rule}</p>
        </div>
    );
}

type NameOf = (id: string) => string;

/** Like `git status`: what the next submit would change on the server. */
function PendingChanges({ rows, nameOf }: { rows: EnrollRow[]; nameOf: NameOf }) {
    const adds = rows.filter((r) => r.change === 'add');
    const drops = rows.filter((r) => r.change === 'drop');
    if (adds.length + drops.length === 0) {
        return (
            <div
                data-testid="enroll-pending"
                className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-2.5 text-sm"
            >
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span className="font-medium text-emerald-800 dark:text-emerald-200">已同步</span>
                {/* <span className={`text-xs ${MUTED}`}>課表和伺服器上的選課一致</span> */}
            </div>
        );
    }
    return (
        <div data-testid="enroll-pending" className="rounded-2xl border border-slate-900/[0.12] px-4 py-3 dark:border-white/[0.08]">
            <div className="text-sm font-semibold">未送出的更動</div>
            <ul className="mt-1.5 space-y-0.5 text-sm">
                {adds.map((r) => (
                    <li key={r.courseId} className={ADD_TONE}>
                        <span className="inline-block w-5 font-semibold">＋</span>
                        {nameOf(r.courseId)}
                    </li>
                ))}
                {drops.map((r) => (
                    <li key={r.courseId} className={DROP_TONE}>
                        <span className="inline-block w-5 font-semibold">－</span>
                        {nameOf(r.courseId)}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Quota({ r }: { r: EnrollRow }) {
    if (r.strategy === 'lottery') return <span>名額 不限</span>;
    if (r.strategy !== 'fcfs' || r.capacity === null || r.taken === null) return <span>名額 —</span>;
    const c = { strategy: r.strategy, capacity: r.capacity, taken: r.taken };
    return (
        <span>
            名額 {r.taken} / {r.capacity}
            {isFullForMe(c, r.held) ? (
                <span className="ml-1.5 font-medium text-rose-600 dark:text-rose-400">已滿</span>
            ) : (
                <span className="ml-1.5 text-[11px]">剩 {seatsLeft(c)}</span>
            )}
        </span>
    );
}

const CHANGE_TAG = {
    add: { label: '＋待送出', tone: ADD_TONE },
    drop: { label: '－待退選', tone: DROP_TONE },
} as const;

function CourseRows({
    rows,
    results,
    byId,
    nameOf,
    overlapsOf,
}: {
    rows: EnrollRow[];
    results: Record<string, EnrollResult>;
    byId: Record<string, Course>;
    nameOf: NameOf;
    overlapsOf: Record<string, string[]>;
}) {
    return (
        <div className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08]">
            <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {rows.map((r) => {
                    const status = STATUS_VIEW[rowStatus(results[r.courseId]?.outcome ?? r.lastOutcome)];
                    const tag = r.change ? CHANGE_TAG[r.change] : null;
                    return (
                        <li
                            key={r.courseId}
                            data-testid="enroll-row"
                            data-change={r.change ?? 'none'}
                            className={`flex items-center gap-3 px-4 py-2.5 ${r.inSchedule ? '' : 'bg-black/[0.04] dark:bg-white/[0.04]'}`}
                        >
                            <div className="min-w-0 flex-1">
                                <div className={`truncate text-sm font-medium ${r.inSchedule ? '' : MUTED}`}>{nameOf(r.courseId)}</div>
                                <div className={`mt-0.5 flex flex-wrap gap-x-3 text-xs tabular-nums ${MUTED}`}>
                                    <span>{byId[r.courseId]?.code ?? r.courseId}</span>
                                    <span>{r.strategy ? STRATEGY_LABEL[r.strategy] : '—'}</span>
                                    <Quota r={r} />
                                    {!r.inSchedule && <span>不在課表</span>}
                                    {overlapsOf[r.courseId] && (
                                        <span className="text-amber-700 dark:text-amber-400">與 {overlapsOf[r.courseId]!.map(nameOf).join('、')} 重疊</span>
                                    )}
                                </div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-0.5">
                                <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
                                {tag ? (
                                    <span className={`text-[11px] font-medium ${tag.tone}`}>{tag.label}</span>
                                ) : (
                                    status.note && <span className={`text-[11px] ${MUTED}`}>{status.note}</span>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function ConfirmDrop({ count, onCancel, onConfirm }: { count: number; onCancel: () => void; onConfirm: () => void }) {
    return (
        <div role="alertdialog" aria-label="確認退選" className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] px-4 py-3">
            <p className="text-sm font-medium text-rose-800 dark:text-rose-200">將退選 {count} 門課，確定送出？</p>
            <div className="mt-2.5 flex justify-end gap-2">
                <Button variant="ghost" onClick={onCancel}>
                    取消
                </Button>
                <Button variant="danger" onClick={onConfirm}>
                    確定送出
                </Button>
            </div>
        </div>
    );
}

export function EnrollView() {
    const user = useAuthStore((s) => s.user);
    const semester = useScheduleStore((s) => s.semester);
    const scheduledIds = useScheduleStore((s) => s.scheduledIds);
    const openModal = useUiStore((s) => s.openModal);

    const [status, setStatus] = useState<EnrollStatus | null>(null);
    const [results, setResults] = useState<Record<string, EnrollResult>>({});
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
    const [now, setNow] = useState(() => Date.now());
    const submittingRef = useRef(false);
    const loadSeq = useRef(0);

    const refresh = useCallback(async () => {
        const seq = ++loadSeq.current;
        setLoading(true);
        try {
            const next = await getEnrollStatus(semester);
            if (seq === loadSeq.current) {
                setStatus(next);
                setCooldownUntil(next.cooldownUntil);
            }
        } catch (e) {
            if (seq === loadSeq.current) setError(message(e));
        } finally {
            if (seq === loadSeq.current) setLoading(false);
        }
    }, [semester]);

    useEffect(() => {
        setStatus(null);
        setResults({});
        setError(null);
        setConfirming(false);
        setCooldownUntil(null);
        if (user) void refresh();
    }, [user, refresh]);

    // Tick once a second only while cooling down; the effect stops itself when the time is up.
    const secondsLeft = cooldownLeft(cooldownUntil, now);
    useEffect(() => {
        if (cooldownUntil === null || cooldownUntil <= Date.now()) return;
        setNow(Date.now());
        const t = setInterval(() => {
            const t2 = Date.now();
            setNow(t2);
            if (t2 >= cooldownUntil) clearInterval(t);
        }, 1000);
        return () => clearInterval(t);
    }, [cooldownUntil]);

    // Held courses that left the schedule may not be in the catalogue cache; load them so rows show names, ≤10 ids per request.
    useEffect(() => {
        const ids = status?.courses.map((c) => c.courseId) ?? [];
        const { ensureCourses } = useCatalogStore.getState();
        void (async () => {
            for (let i = 0; i < ids.length; i += 10) await ensureCourses(semester, ids.slice(i, i + 10));
        })();
    }, [status, semester]);

    // Compared against the live schedule, so edits show up here before anything is saved or refetched.
    const diff = useMemo(() => diffEnrollment(scheduledIds, status), [scheduledIds, status]);
    // A course dropped by the last submit is neither scheduled nor held any more; keep it visible as 已退選 until the next submit.
    const rows = useMemo(() => {
        const listed = new Set(diff.map((r) => r.courseId));
        const dropped = Object.values(results)
            .filter((r) => r.outcome === 'dropped' && !listed.has(r.courseId))
            .map(
                (r): EnrollRow => ({
                    courseId: r.courseId,
                    inSchedule: false,
                    held: false,
                    lastOutcome: 'dropped',
                    change: null,
                    strategy: r.strategy,
                    capacity: null,
                    taken: null,
                }),
            );
        return [...diff, ...dropped];
    }, [diff, results]);
    const ids = useMemo(() => rows.map((r) => r.courseId), [rows]);
    const known = useCourses(ids);
    const byId = useMemo(() => Object.fromEntries(known.map((c) => [c.id, c])), [known]);
    const nameOf = useCallback((id: string) => byId[id]?.name || results[id]?.name || id, [byId, results]);
    // Only scheduled courses can clash; overlapping ones are listed together and tagged.
    const grouped = useMemo(() => {
        const scheduled = new Set(scheduledIds);
        return groupOverlaps(rows, known.filter((c) => scheduled.has(c.id)));
    }, [rows, known, scheduledIds]);
    const hasOverlap = Object.keys(grouped.overlapsOf).length > 0;

    const dropCount = diff.filter((r) => r.change === 'drop').length;
    const changeCount = diff.filter((r) => r.change !== null).length;

    const submit = async () => {
        if (submittingRef.current) return;
        submittingRef.current = true;
        setConfirming(false);
        setSubmitting(true);
        setError(null);
        try {
            // The Worker syncs from the saved schedule, so push any local edits first.
            await flushNow();
            if (useSyncStatus.getState().status !== 'saved') throw new Error(NOT_SYNCED);
            const res = await submitEnroll(semester);
            setResults(Object.fromEntries(res.results.map((r) => [r.courseId, r])));
            await refresh();
        } catch (e) {
            if (e instanceof CooldownError) {
                // The server says wait; show the countdown instead of an error. Without a time, ask the status for it.
                if (e.cooldownUntil !== null) setCooldownUntil(e.cooldownUntil);
                else await refresh();
            } else {
                setError(message(e));
            }
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    if (!user) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm font-medium">請先登入!</p>
                <p className={`text-xs ${MUTED}`}>選課送出需帳號驗證。</p>
                <Button variant="primary" onClick={() => openModal({ kind: 'auth' })}>
                    登入
                </Button>
            </div>
        );
    }

    const phase = status?.phase ?? 'closed';

    return (
        <div data-testid="enroll-view" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-1">
            {status ? <PhaseBanner phase={phase} /> : <div className={`rounded-2xl px-4 py-3 text-sm ${MUTED}`}>{loading ? '讀取選課狀態…' : ''}</div>}

            {status && <PendingChanges rows={diff} nameOf={nameOf} />}

            <div className="flex flex-wrap items-center gap-2">
                <Button
                    variant="primary"
                    className="min-w-[8rem]"
                    disabled={!status || !isOpenPhase(phase) || secondsLeft > 0 || submitting || confirming || changeCount === 0}
                    aria-busy={submitting}
                    onClick={() => (dropCount > 0 ? setConfirming(true) : void submit())}
                >
                    {submitting && <SpinnerIcon className="animate-spin" />}
                    {submitting ? '送出中…' : '送出選課'}
                </Button>
                <Button variant="ghost" disabled={loading || submitting} onClick={() => void refresh()}>
                    <ResetIcon className={loading ? 'animate-spin' : ''} />
                    重新整理
                </Button>
            </div>

            {status && isOpenPhase(phase) && secondsLeft > 0 && (
                <p role="status" data-testid="enroll-cooldown" className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm tabular-nums text-amber-800 dark:text-amber-200">
                    {formatCooldown(secondsLeft)}後可再送出
                </p>
            )}

            {confirming && <ConfirmDrop count={dropCount} onCancel={() => setConfirming(false)} onConfirm={() => void submit()} />}

            {error && (
                <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
                    {error}
                </p>
            )}

            {status && rows.length === 0 && <p className={`px-1 text-sm ${MUTED}`}>課表裡還沒有課，請先排課。</p>}
            {status && hasOverlap && (
                <p data-testid="enroll-overlap-note" className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    {OVERLAP_PRIORITY_NOTE}
                </p>
            )}
            {status && rows.length > 0 && <CourseRows rows={grouped.rows} results={results} byId={byId} nameOf={nameOf} overlapsOf={grouped.overlapsOf} />}
        </div>
    );
}

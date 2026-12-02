import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { COMMON_PARTS, COMMON_SLOTS, GE_AREAS, GE_AREA_KEYS, slotLabel, type CommonPart, type CommonSlot } from '../../domain/commonCredits';
import {
    BUCKETS,
    BUCKET_LABEL,
    commonBreakdown,
    computeProgress,
    countCourses,
    remaining,
    type Bucket,
    type CountedCourse,
    type CreditProgress,
    type CurriculumMap,
    type MapCourse,
    type MapSection,
    type PartProgress,
} from '../../domain/creditMap';
import { useCourses } from '../../hooks/useCourses';
import { useAuthStore } from '../../stores/authStore';
import { useCreditStore } from '../../stores/creditStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { CheckIcon, ChevronDownIcon, SpinnerIcon } from '../ui/icons';

const MUTED = 'text-slate-600 dark:text-neutral-400';
const CARD = 'rounded-2xl border border-slate-900/[0.12] bg-slate-50/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-neutral-800/60 dark:shadow-none';
const DIVIDE = 'divide-y divide-slate-900/[0.08] dark:divide-white/[0.06]';
const TRACK = 'bg-slate-900/[0.10] dark:bg-white/10';

const COLOR: Record<Bucket, { solid: string; light: string; dot: string }> = {
    common: { solid: 'bg-sky-500', light: 'bg-sky-500/35', dot: 'bg-sky-500' },
    deptRequired: { solid: 'bg-rose-500', light: 'bg-rose-500/35', dot: 'bg-rose-500' },
    deptElective: { solid: 'bg-amber-500', light: 'bg-amber-500/35', dot: 'bg-amber-500' },
    free: { solid: 'bg-emerald-500', light: 'bg-emerald-500/35', dot: 'bg-emerald-500' },
};

const pct = (n: number, of: number) => (of > 0 ? Math.min(100, (n / of) * 100) : 0);
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Graduation progress across the full width: one stacked bar, done solid and in-progress light, per bucket. */
function SummaryCard({ progress, title, subtitle, status }: { progress: CreditProgress; title: string; subtitle: string; status: ReactNode }) {
    const total = progress.total;
    const left = remaining(total);
    const scale = total.required ?? Math.max(total.done + total.inProgress, 1);
    return (
        <section aria-label="畢業進度" className={`${CARD} px-4 py-3.5`}>
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                    <div className={`truncate text-xs ${MUTED}`}>
                        {title} · {subtitle}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                        <span data-testid="credit-total-done" className="text-3xl font-semibold tracking-tight">
                            {fmt(total.done)}
                        </span>
                        <span className={`text-sm ${MUTED}`}>/ {total.required ?? '—'} 學分</span>
                    </div>
                </div>
                <div className="text-right text-xs tabular-nums">
                    {left !== null && (
                        <div className={`text-sm font-semibold ${left > 0 ? 'text-blue-700 dark:text-blue-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            {left > 0 ? `還差 ${fmt(left)} 學分` : '已達畢業學分'}
                        </div>
                    )}
                    <div className={MUTED}>
                        修課中 {fmt(total.inProgress)} {status && <>· {status}</>}
                    </div>
                </div>
            </div>
            <div className={`mb-3 mt-3 flex h-2.5 gap-px overflow-hidden rounded-full ${TRACK}`}>
                {BUCKETS.flatMap((b) => [
                    <div key={`${b}-d`} className={COLOR[b].solid} style={{ width: `${pct(progress[b].done, scale)}%` }} />,
                    <div key={`${b}-i`} className={COLOR[b].light} style={{ width: `${pct(progress[b].inProgress, scale)}%` }} />,
                ])}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                {BUCKETS.map((b) => {
                    const p = progress[b];
                    return (
                        <div key={b} data-testid={`credit-card-${b}`} className="min-w-0">
                            <div className={`flex items-center gap-1.5 text-xs ${MUTED}`}>
                                <span className={`h-2 w-2 shrink-0 rounded-full ${COLOR[b].dot}`} />
                                {BUCKET_LABEL[b]}
                            </div>
                            <div className="tabular-nums">
                                <span className="text-base font-semibold">{fmt(p.done)}</span>
                                <span className={`text-xs ${MUTED}`}> / {p.required ?? '—'}</span>
                                {p.inProgress > 0 && <span className={`ml-1 text-[11px] ${MUTED}`}>+{fmt(p.inProgress)}</span>}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

/** An inset grouped card whose header collapses its body, like a disclosure row in iOS Settings. */
function Disclosure({
    title,
    aside,
    defaultOpen = false,
    children,
}: {
    title: string;
    aside?: ReactNode;
    defaultOpen?: boolean;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <section aria-label={title} className={`${CARD} overflow-hidden`}>
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left transition hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
            >
                <ChevronDownIcon className={`shrink-0 transition-transform duration-200 ${MUTED} ${open ? '' : '-rotate-90'}`} />
                <h3 className="flex-1 text-sm font-semibold">{title}</h3>
                {aside && <span className={`text-xs tabular-nums ${MUTED}`}>{aside}</span>}
            </button>
            {open && <div className="border-t border-black/[0.05] dark:border-white/[0.06]">{children}</div>}
        </section>
    );
}

function MiniBar({ p, solid, light }: { p: PartProgress; solid: string; light: string }) {
    const of = p.required ?? p.max ?? Math.max(p.done + p.inProgress, 1);
    const donePct = pct(p.done, of);
    return (
        <div className={`flex h-1 w-16 shrink-0 overflow-hidden rounded-full ${TRACK}`}>
            <div className={solid} style={{ width: `${donePct}%` }} />
            <div className={light} style={{ width: `${Math.min(100 - donePct, pct(p.inProgress, of))}%` }} />
        </div>
    );
}

const target = (p: PartProgress) => (p.required !== null ? `${p.required}` : p.max !== undefined ? `至多 ${p.max}` : '—');

function AreaChip({ label, p }: { label: string; p: PartProgress }) {
    const met = p.required !== null && p.done >= p.required;
    const tone = met
        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
        : p.inProgress > 0
            ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
            : 'bg-black/[0.04] text-slate-600 dark:bg-white/[0.06] dark:text-neutral-400';
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] tabular-nums ${tone}`}>
            {met && <CheckIcon className="h-3 w-3" />}
            {label} {fmt(p.done)}
            {p.inProgress > 0 && `+${fmt(p.inProgress)}`}/{target(p)}
        </span>
    );
}

function CommonBody({ breakdown, courses }: { breakdown: ReturnType<typeof commonBreakdown>; courses: CountedCourse[] }) {
    const [listOpen, setListOpen] = useState(false);
    const row = (part: CommonPart, extra?: ReactNode) => {
        const p = breakdown.parts[part];
        return (
            <li key={part} data-testid={`common-part-${part}`} className="px-3.5 py-2">
                <div className="flex items-center gap-2 text-sm">
                    <span className="flex-1">{COMMON_PARTS[part].label}</span>
                    <span className={`text-xs tabular-nums ${MUTED}`}>
                        {fmt(p.done)}
                        {p.inProgress > 0 && <span className="text-sky-600 dark:text-sky-400"> +{fmt(p.inProgress)}</span>} / {target(p)}
                    </span>
                    <MiniBar p={p} solid={COLOR.common.solid} light={COLOR.common.light} />
                </div>
                {extra}
            </li>
        );
    };
    const visibleAreas = GE_AREA_KEYS.filter((a) => a !== 'other' || breakdown.areas.other.done + breakdown.areas.other.inProgress > 0);
    return (
        <>
            <ul className={DIVIDE}>
                {row('chinese')}
                {row('english')}
                {row(
                    'ge',
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {visibleAreas.map((a) => (
                            <AreaChip key={a} label={GE_AREAS[a].label} p={breakdown.areas[a]} />
                        ))}
                    </div>,
                )}
                {row('pe')}
                {breakdown.unassigned.done + breakdown.unassigned.inProgress > 0 && (
                    <li className={`px-3.5 py-2 text-xs ${MUTED}`}>未指定項目的共同必修 {fmt(breakdown.unassigned.done + breakdown.unassigned.inProgress)} 學分</li>
                )}
            </ul>
            {courses.length > 0 && (
                <div className="border-t border-black/[0.05] dark:border-white/[0.06]">
                    <button type="button" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)} className={`flex w-full items-center gap-1 px-3.5 py-2 text-xs ${MUTED}`}>
                        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${listOpen ? '' : '-rotate-90'}`} />
                        詳細 {courses.length} 門課資訊
                    </button>
                    {listOpen && <CountedRows courses={courses} />}
                </div>
            )}
        </>
    );
}

const STATE_TAG = {
    done: { label: '已修', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
    inProgress: { label: '修課中', tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
    none: { label: '未修', tone: 'bg-black/[0.04] text-slate-600 dark:bg-white/[0.06] dark:text-neutral-400' },
} as const;

function Tag({ state }: { state: keyof typeof STATE_TAG }) {
    return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${STATE_TAG[state].tone}`}>{STATE_TAG[state].label}</span>;
}

function CountedRows({ courses }: { courses: CountedCourse[] }) {
    return (
        <ul className={`${DIVIDE} border-t border-black/[0.05] dark:border-white/[0.06]`}>
            {courses.map((c) => (
                <li key={c.key} className="flex items-center gap-2 px-3.5 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className={`text-xs tabular-nums ${MUTED}`}>
                        {c.slot ? `${slotLabel(c.slot)} · ` : ''}
                        {fmt(c.credits)} 學分
                    </span>
                    <Tag state={c.state} />
                </li>
            ))}
        </ul>
    );
}

function MapGroup({
    name,
    courses,
    taken,
    scheduledCodes,
    canEdit,
    onToggle,
}: {
    name: string;
    courses: MapCourse[];
    taken: ReadonlySet<string>;
    scheduledCodes: ReadonlySet<string>;
    canEdit: boolean;
    onToggle: (code: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const doneCredits = courses.filter((c) => taken.has(c.code)).reduce((n, c) => n + c.credits, 0);
    const active = courses.filter((c) => taken.has(c.code) || scheduledCodes.has(c.code)).length;
    return (
        <li>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm hover:bg-black/[0.02] dark:hover:bg-white/[0.03]">
                <ChevronDownIcon className={`h-3.5 w-3.5 shrink-0 transition-transform ${MUTED} ${open ? '' : '-rotate-90'}`} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className={`text-xs tabular-nums ${MUTED}`}>
                    {active > 0 ? `${active}/${courses.length} 門 · 已修 ${fmt(doneCredits)} 學分` : `${courses.length} 門`}
                </span>
            </button>
            {open && (
                <ul className={`${DIVIDE} bg-black/[0.015] dark:bg-white/[0.02]`}>
                    {courses.map((c) => {
                        const state = taken.has(c.code) ? 'done' : scheduledCodes.has(c.code) ? 'inProgress' : 'none';
                        return (
                            <li key={c.code} data-testid="map-course" data-code={c.code} className="flex items-center gap-2.5 py-1.5 pl-9 pr-3.5">
                                <input
                                    type="checkbox"
                                    aria-label={`${c.name} 已修過`}
                                    checked={taken.has(c.code)}
                                    disabled={!canEdit}
                                    onChange={() => onToggle(c.code)}
                                    className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-sm">{c.name}</div>
                                    <div className={`truncate text-[11px] tabular-nums ${MUTED}`}>
                                        {c.code} · {fmt(c.credits)} 學分{c.remarks ? ` · ${c.remarks}` : ''}
                                    </div>
                                </div>
                                <Tag state={state} />
                            </li>
                        );
                    })}
                </ul>
            )}
        </li>
    );
}

function MapSectionBody(props: {
    map: CurriculumMap;
    section: MapSection;
    taken: ReadonlySet<string>;
    scheduledCodes: ReadonlySet<string>;
    canEdit: boolean;
    onToggle: (code: string) => void;
}) {
    const { map, section } = props;
    const groups = useMemo(() => {
        const out = new Map<string, MapCourse[]>();
        for (const c of map.courses) {
            if (c.section !== section) continue;
            const key = [c.groupPath, c.groupName].filter(Boolean).join(' ') || '課程';
            out.set(key, [...(out.get(key) ?? []), c]);
        }
        return [...out];
    }, [map, section]);
    if (groups.length === 0) return <p className={`px-3.5 py-2.5 text-xs ${MUTED}`}>地圖上沒有列出課程。</p>;
    return (
        <ul className={DIVIDE}>
            {groups.map(([name, courses]) => (
                <MapGroup key={name} name={name} courses={courses} {...props} />
            ))}
        </ul>
    );
}

const INPUT =
    'rounded-lg border border-black/[0.08] bg-white/80 px-2.5 py-1.5 text-sm outline-none focus:border-blue-500 disabled:opacity-60 dark:border-white/10 dark:bg-neutral-900/60';

function CustomCourses({ canEdit }: { canEdit: boolean }) {
    const custom = useCreditStore((s) => s.record.custom);
    const addCustom = useCreditStore((s) => s.addCustom);
    const removeCustom = useCreditStore((s) => s.removeCustom);
    const [name, setName] = useState('');
    const [credits, setCredits] = useState('2');
    const [bucket, setBucket] = useState<Bucket>('free');
    const [slot, setSlot] = useState<CommonSlot>('ge:humanities');
    const n = Number(credits);
    const valid = name.trim() !== '' && Number.isFinite(n) && n > 0 && n <= 20;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (!valid || !canEdit) return;
        addCustom({ name, credits: n, bucket, ...(bucket === 'common' ? { slot } : {}) });
        setName('');
    };

    return (
        <>
            {custom.length > 0 && (
                <ul className={DIVIDE}>
                    {custom.map((c) => (
                        <li key={c.id} data-testid="custom-course" className="flex items-center gap-2 px-3.5 py-1.5 text-sm">
                            <span className="min-w-0 flex-1 truncate">{c.name}</span>
                            <span className={`text-xs tabular-nums ${MUTED}`}>
                                {fmt(c.credits)} 學分 · {c.bucket === 'common' && c.slot ? slotLabel(c.slot) : BUCKET_LABEL[c.bucket]}
                            </span>
                            <Button variant="danger" className="!px-2 !py-0.5 text-xs" disabled={!canEdit} onClick={() => removeCustom(c.id)}>
                                刪除
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            <form onSubmit={submit} className="flex flex-wrap items-center gap-2 border-t border-black/[0.05] px-3.5 py-2.5 dark:border-white/[0.06]" aria-label="新增其他已修">
                <input className={`${INPUT} min-w-0 flex-1 basis-36`} placeholder="課名" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
                <input
                    className={`${INPUT} w-16 tabular-nums`}
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.5}
                    aria-label="學分"
                    value={credits}
                    disabled={!canEdit}
                    onChange={(e) => setCredits(e.target.value)}
                />
                <select className={INPUT} aria-label="類別" value={bucket} disabled={!canEdit} onChange={(e) => setBucket(BUCKETS.find((b) => b === e.target.value) ?? 'free')}>
                    {BUCKETS.map((b) => (
                        <option key={b} value={b}>
                            {BUCKET_LABEL[b]}
                        </option>
                    ))}
                </select>
                {bucket === 'common' && (
                    <select className={INPUT} aria-label="共同必修項目" value={slot} disabled={!canEdit} onChange={(e) => setSlot(COMMON_SLOTS.find((s) => s === e.target.value) ?? 'ge:other')}>
                        {COMMON_SLOTS.map((s) => (
                            <option key={s} value={s}>
                                {slotLabel(s)}
                            </option>
                        ))}
                    </select>
                )}
                <Button type="submit" variant="primary" disabled={!canEdit || !valid}>
                    新增
                </Button>
            </form>
        </>
    );
}

const ofTarget = (p: { done: number; inProgress: number; required: number | null }) =>
    `${fmt(p.done)}${p.inProgress > 0 ? ` +${fmt(p.inProgress)}` : ''} / ${p.required ?? '—'}`;

export function CreditMapView() {
    const user = useAuthStore((s) => s.user);
    const majorDept = useScheduleStore((s) => s.majorDept);
    const scheduledIds = useScheduleStore((s) => s.scheduledIds);
    const scheduled = useCourses(scheduledIds);
    const openModal = useUiStore((s) => s.openModal);
    const entry = useCreditStore((s) => s.maps[majorDept]);
    const record = useCreditStore((s) => s.record);
    const recordStatus = useCreditStore((s) => s.recordStatus);
    const recordError = useCreditStore((s) => s.recordError);
    const { loadMap, setOwner, toggleTaken } = useCreditStore.getState();

    useEffect(() => void loadMap(majorDept), [loadMap, majorDept]);
    useEffect(() => void setOwner(user?.id ?? null), [setOwner, user?.id]);

    const map = entry?.status === 'ready' ? entry.map : null;
    const progress = useMemo(() => computeProgress(map, record, scheduled), [map, record, scheduled]);
    const breakdown = useMemo(() => commonBreakdown(map, record, scheduled), [map, record, scheduled]);
    const counted = useMemo(() => countCourses(map, record, scheduled), [map, record, scheduled]);
    const taken = useMemo(() => new Set(record.takenCodes), [record.takenCodes]);
    const scheduledCodes = useMemo(() => new Set(scheduled.map((c) => c.code)), [scheduled]);
    const canEdit = !!user && (recordStatus === 'ready' || recordStatus === 'saving');
    const otherScheduled = counted.filter((c) => c.bucket === 'free' && c.source === 'schedule');
    const sectionCount = (s: MapSection) => map?.courses.filter((c) => c.section === s).length ?? 0;

    const status = !user ? null : recordStatus === 'loading' ? (
        <span className="inline-flex items-center gap-1">
            <SpinnerIcon className="animate-spin" />
            讀取紀錄
        </span>
    ) : recordStatus === 'saving' ? (
        '儲存中…'
    ) : recordStatus === 'error' ? (
        <span className="text-rose-600 dark:text-rose-400">無法同步：{recordError}</span>
    ) : (
        '已儲存'
    );

    return (
        <div data-testid="credit-map-view" className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-4 pt-1">
            <SummaryCard progress={progress} title={map?.deptName || majorDept} subtitle={map ? `${map.year} 學年修課地圖` : '畢業學分統計'} status={status} />

            {!user && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-500/[0.07] px-3.5 py-2 text-xs text-blue-800 dark:text-blue-200">
                    <span>登入後可勾選已修課程並記錄其他已修</span>
                    <button type="button" className="font-semibold hover:underline" onClick={() => openModal({ kind: 'auth' })}>
                        登入
                    </button>
                </div>
            )}
            {entry?.status === 'loading' && (
                <p className={`flex items-center gap-1.5 px-1 text-xs ${MUTED}`}>
                    <SpinnerIcon className="animate-spin" />
                    讀取修課地圖…
                </p>
            )}
            {entry?.status === 'error' && (
                <p role="alert" className="rounded-xl bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                    修課地圖讀取失敗：{entry.message}
                </p>
            )}
            {entry?.status === 'ready' && !map && (
                <p data-testid="no-map" className="rounded-xl bg-amber-500/[0.08] px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                    此系所目前沒有修課地圖，仍可記錄其他已修課程。
                </p>
            )}

            <Disclosure title="共同必修" aside={ofTarget(progress.common)} defaultOpen>
                <CommonBody breakdown={breakdown} courses={counted.filter((c) => c.bucket === 'common')} />
            </Disclosure>

            {map && (
                <>
                    <Disclosure title="系必修" aside={`${ofTarget(progress.deptRequired)} · ${sectionCount('dept_required')} 門`}>
                        <MapSectionBody map={map} section="dept_required" taken={taken} scheduledCodes={scheduledCodes} canEdit={canEdit} onToggle={toggleTaken} />
                    </Disclosure>
                    <Disclosure title="系選修" aside={`${ofTarget(progress.deptElective)} · ${sectionCount('dept_elective')} 門`}>
                        <MapSectionBody map={map} section="dept_elective" taken={taken} scheduledCodes={scheduledCodes} canEdit={canEdit} onToggle={toggleTaken} />
                    </Disclosure>
                </>
            )}

            <Disclosure title="自由選修與其他已修" aside={ofTarget(progress.free)}>
                {otherScheduled.length > 0 && (
                    <>
                        <div className={`px-3.5 pt-2 text-[11px] font-medium ${MUTED}`}>本學期其他課程</div>
                        <CountedRows courses={otherScheduled} />
                    </>
                )}
                <div className={`px-3.5 pt-2 text-[11px] font-medium ${MUTED}`}>其他已修（不在地圖上的課）</div>
                <CustomCourses canEdit={canEdit} />
            </Disclosure>
        </div>
    );
}

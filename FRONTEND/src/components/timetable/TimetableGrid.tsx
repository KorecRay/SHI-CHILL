import { useEffect, useMemo, useState } from 'react';
import { lanesByDay, layoutBlocks, MAX_LANES, MOBILE_MAX_LANES, toGridBlocks } from '../../domain/blocks';
import { findConflicts } from '../../domain/conflict';
import { DAYS, PERIODS, periodIndex } from '../../domain/periods';
import { allowDrop, readDrop } from '../../hooks/dragPayload';
import { useCourses } from '../../hooks/useCourses';
import { useDragActive } from '../../hooks/useDragActive';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { OverlapPopover } from './OverlapPopover';
import { ScheduleBlock } from './ScheduleBlock';

const ROW_H = 57;
const HEADER_H = 32;
/** Row lines only; day boundaries come from the day stripes, so they read stronger than lanes inside a day. */
const ROW_LINE = 'border-t border-slate-900/[0.09] dark:border-white/[0.06]';
/** One flat background for every day; only a thin line separates days. */
const DAY_LINE = 'border-l border-slate-900/[0.12] dark:border-white/[0.08]';
const MOBILE_QUERY = '(max-width: 640px)';
/** Extra width per extra lane, kept small so the grid never needs to scroll sideways for it. */
const WIDEN_PER_LANE = 0.35;

function useIsMobile() {
    const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches);
    useEffect(() => {
        const mq = window.matchMedia(MOBILE_QUERY);
        const on = () => setMobile(mq.matches);
        mq.addEventListener('change', on);
        return () => mq.removeEventListener('change', on);
    }, []);
    return mobile;
}

export function TimetableGrid() {
    const scheduledIds = useScheduleStore((s) => s.scheduledIds);
    const showTime = useScheduleStore((s) => s.settings.showPeriodTime);
    const schedule = useScheduleStore((s) => s.schedule);
    const editMode = useUiStore((s) => s.editMode);
    const drag = useDragActive();
    const courseById = useCatalogStore((s) => s.courseById);
    const scheduled = useCourses(scheduledIds);
    const mobile = useIsMobile();
    const { blocks, groups } = useMemo(
        () => layoutBlocks(toGridBlocks(scheduled), mobile ? MOBILE_MAX_LANES : MAX_LANES),
        [scheduled, mobile],
    );
    const columns = useMemo(() => {
        const lanes = lanesByDay(groups);
        return DAYS.map((d) => `minmax(0, ${1 + ((lanes.get(d.id) ?? 1) - 1) * WIDEN_PER_LANE}fr)`).join(' ');
    }, [groups]);

    const preview = useMemo(() => {
        const course = drag && drag.from !== 'grid' ? courseById[drag.courseId] : undefined;
        if (!course) return null;
        const keys = new Set(course.timeSlots.map((s) => `${s.day}-${periodIndex(s.period)}`));
        return { keys, conflict: findConflicts(course, scheduled).length > 0 };
    }, [drag, courseById, scheduled]);

    return (
        <div
            className="min-h-0 flex-1 overflow-auto"
            onDragOver={(e) => editMode && allowDrop(e)}
            onDrop={(e) => {
                const p = readDrop(e);
                if (editMode && p && p.from !== 'grid') schedule(p.courseId);
            }}
        >
            <div
                data-export-root
                className="grid bg-transparent"
                style={{
                    minWidth: 600,
                    gridTemplateColumns: `4rem ${columns}`,
                    gridTemplateRows: `${HEADER_H}px repeat(${PERIODS.length}, ${ROW_H}px)`,
                }}
            >
                {/* Day columns: one per day from the header to the last period, with a line between days. */}
                {DAYS.map((d) => (
                    <div
                        key={`stripe-${d.id}`}
                        aria-hidden="true"
                        data-testid="day-stripe"
                        className={DAY_LINE}
                        style={{ gridColumn: d.id + 1, gridRow: `1 / span ${PERIODS.length + 1}` }}
                    />
                ))}

                <div style={{ gridRow: 1, gridColumn: 1 }} />
                {DAYS.map((d) => (
                    <div
                        key={d.id}
                        style={{ gridRow: 1, gridColumn: d.id + 1 }}
                        className="flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-neutral-400"
                    >
                        週{d.label}
                    </div>
                ))}

                {PERIODS.map((p, i) => (
                    <div
                        key={p.id}
                        style={{ gridRow: i + 2, gridColumn: 1 }}
                        className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 ${ROW_LINE}`}
                    >
                        <span className="font-bold text-slate-700 dark:text-neutral-500">{p.id}</span>
                        {showTime && (
                            <span className="text-[10px] leading-tight tabular-nums text-slate-600 dark:text-slate-400">
                                {p.start}
                                <br />
                                {p.end}
                            </span>
                        )}
                    </div>
                ))}

                {PERIODS.flatMap((p, i) =>
                    DAYS.map((d) => {
                        const hit = preview?.keys.has(`${d.id}-${i}`);
                        const tone = !hit ? '' : preview?.conflict ? 'bg-rose-500/20' : 'bg-blue-500/20';
                        return (
                            <div
                                key={`${d.id}-${p.id}`}
                                style={{ gridRow: i + 2, gridColumn: d.id + 1 }}
                                className={`${ROW_LINE} transition-colors ${tone}`}
                            />
                        );
                    }),
                )}

                {/* One rounded box per overlap (衝堂) group, tinted amber so clashes stand out from the flat grid. */}
                {groups.map((g) => (
                    <div
                        key={`box-${g.key}`}
                        aria-hidden="true"
                        data-testid="overlap-group"
                        className="pointer-events-none relative -m-[2px] rounded-[14px] border-2 border-amber-500/55 bg-amber-500/[0.07] dark:border-amber-400/40 dark:bg-amber-400/[0.08]"
                        style={{ gridColumn: g.day + 1, gridRow: `${g.startIdx + 2} / span ${g.span}` }}
                    >
                        {Array.from({ length: g.lanes - 1 }, (_, i) => (
                            <span
                                key={i}
                                className="absolute inset-y-1 w-px bg-amber-500/25 dark:bg-amber-400/25"
                                style={{ left: `${((i + 1) * 100) / g.lanes}%` }}
                            />
                        ))}
                    </div>
                ))}

                {blocks.map((b) => (
                    <ScheduleBlock key={`${b.course.id}-${b.day}-${b.startIdx}`} block={b} />
                ))}
                {groups
                    .filter((g) => g.hidden > 0)
                    .map((g) => (
                        <OverlapPopover key={g.key} group={g} />
                    ))}
            </div>
        </div>
    );
}

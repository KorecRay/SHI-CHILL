import { useMemo } from 'react';
import { toGridBlocks } from '../../domain/blocks';
import { findConflicts } from '../../domain/conflict';
import { DAYS, PERIODS, periodIndex } from '../../domain/periods';
import { allowDrop, readDrop } from '../../hooks/dragPayload';
import { useCourses } from '../../hooks/useCourses';
import { useDragActive } from '../../hooks/useDragActive';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { ScheduleBlock } from './ScheduleBlock';

const ROW_H = 57;
const HEADER_H = 32;
const CELL = 'border-t border-l border-black/[0.04] dark:border-white/[0.06]';

export function TimetableGrid() {
    const scheduledIds = useScheduleStore((s) => s.scheduledIds);
    const showTime = useScheduleStore((s) => s.settings.showPeriodTime);
    const schedule = useScheduleStore((s) => s.schedule);
    const editMode = useUiStore((s) => s.editMode);
    const drag = useDragActive();
    const courseById = useCatalogStore((s) => s.courseById);
    const scheduled = useCourses(scheduledIds);
    const blocks = useMemo(() => toGridBlocks(scheduled), [scheduled]);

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
                    gridTemplateColumns: '4rem repeat(6, minmax(0, 1fr))',
                    gridTemplateRows: `${HEADER_H}px repeat(${PERIODS.length}, ${ROW_H}px)`,
                }}
            >
                <div />
                {DAYS.map((d) => (
                    <div key={d.id} className="flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-neutral-400">
                        週{d.label}
                    </div>
                ))}

                {PERIODS.map((p, i) => (
                    <div
                        key={p.id}
                        style={{ gridRow: i + 2, gridColumn: 1 }}
                        className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 ${CELL}`}
                    >
                        <span className="font-bold text-slate-600 dark:text-neutral-500">{p.id}</span>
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
                                className={`${CELL} transition-colors ${tone}`}
                            />
                        );
                    }),
                )}

                {blocks.map((b) => (
                    <ScheduleBlock key={`${b.course.id}-${b.day}-${b.startIdx}`} block={b} />
                ))}
            </div>
        </div>
    );
}

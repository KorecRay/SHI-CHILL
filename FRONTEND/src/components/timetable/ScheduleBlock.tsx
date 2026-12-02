import { COLOR_MODES, CATEGORIES } from '../../domain/categories';
import type { LaidBlock } from '../../domain/blocks';
import { classify } from '../../domain/credits';
import { endDrag, startDrag } from '../../hooks/dragPayload';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';

export function ScheduleBlock({ block }: { block: LaidBlock }) {
    const { course, day, startIdx, span, location, lane, lanes, overlaps } = block;
    const overlapHint = overlaps.length > 0 ? `
與 ${overlaps.join('、')} 重疊` : '';
    const majorDept = useScheduleStore((s) => s.majorDept);
    const colorMode = useScheduleStore((s) => s.settings.colorMode);
    const filter = useUiStore((s) => s.categoryFilter);
    const editMode = useUiStore((s) => s.editMode);
    const openModal = useUiStore((s) => s.openModal);

    const category = classify(course, majorDept);
    const style = (COLOR_MODES[colorMode] ?? COLOR_MODES[0])?.pick(category) ?? CATEGORIES[category];
    const dimmed = filter !== null && filter !== category;

    const displayLoc = block.buildingName
        ? `${block.buildingName} ${block.floorText ?? ''}`.trim()
        : location;
    const fullLoc = block.buildingName
        ? `${block.buildingName} ${block.floorText ?? ''} (${location})`.trim()
        : location;

    return (
        <div
            className="min-h-0 p-[2px]"
            style={{
                gridColumn: day + 1,
                gridRow: `${startIdx + 2} / span ${span}`,
                // Overlapping courses share their day column side by side, inside the group container.
                width: `${100 / lanes}%`,
                marginLeft: `${(lane * 100) / lanes}%`,
                zIndex: 10,
            }}
        >
            <div
                draggable={editMode}
                onDragStart={(e) => startDrag(e, { courseId: course.id, from: 'grid' })}
                onDragEnd={endDrag}
                onClick={() => openModal({ kind: 'detail', courseId: course.id })}
                data-testid="schedule-block"
                data-overlap={overlaps.length > 0 || undefined}
                title={`${course.name}　${fullLoc}${overlapHint}`}
                className={`h-full cursor-pointer overflow-hidden rounded-xl border-l-4 p-2 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${style.block} ${overlaps.length > 0 ? 'outline-dashed outline-1 -outline-offset-2 outline-black/35 dark:outline-white/45' : ''} ${dimmed ? 'opacity-25' : ''
                    }`}
            >
                <div className={`truncate font-semibold leading-tight ${lanes > 1 ? "text-[11px]" : "text-[13px]"}`}>{course.name}</div>
                {span > 1 && <div className="mt-0.5 truncate text-[11px] opacity-70">{displayLoc}</div>}
                {span > 2 && <div className="mt-0.5 truncate text-[11px] opacity-70">{course.teacher}</div>}
            </div>
        </div>
    );
}

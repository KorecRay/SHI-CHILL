import { COLOR_MODES, CATEGORIES } from '../../domain/categories';
import type { GridBlock } from '../../domain/blocks';
import { classify } from '../../domain/credits';
import { endDrag, startDrag } from '../../hooks/dragPayload';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';

export function ScheduleBlock({ block }: { block: GridBlock }) {
    const { course, day, startIdx, span, location } = block;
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
            style={{ gridColumn: day + 1, gridRow: `${startIdx + 2} / span ${span}` }}
        >
            <div
                draggable={editMode}
                onDragStart={(e) => startDrag(e, { courseId: course.id, from: 'grid' })}
                onDragEnd={endDrag}
                onClick={() => openModal({ kind: 'detail', courseId: course.id })}
                data-testid="schedule-block"
                title={`${course.name}　${fullLoc}`}
                className={`h-full cursor-pointer overflow-hidden rounded-xl border-l-4 p-2 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${style.block} ${dimmed ? 'opacity-25' : ''
                    }`}
            >
                <div className="truncate text-[13px] font-semibold leading-tight">{course.name}</div>
                {span > 1 && <div className="mt-0.5 truncate text-[11px] opacity-70">{displayLoc}</div>}
                {span > 2 && <div className="mt-0.5 truncate text-[11px] opacity-70">{course.teacher}</div>}
            </div>
        </div>
    );
}

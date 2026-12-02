import type { Course, Day } from './types';
import { periodIndex } from './periods';

export interface GridBlock {
    course: Course;
    day: Day;
    startIdx: number;
    span: number;
    location: string;
    buildingName?: string;
    floorText?: string;
}

export function toGridBlocks(courses: Course[]): GridBlock[] {
    const blocks: GridBlock[] = [];
    for (const course of courses) {
        const byDay = new Map<Day, { idx: number; location: string; buildingName?: string; floorText?: string }[]>();
        for (const s of course.timeSlots) {
            const list = byDay.get(s.day) ?? [];
            list.push({ idx: periodIndex(s.period), location: s.location, buildingName: s.buildingName, floorText: s.floorText });
            byDay.set(s.day, list);
        }
        for (const [day, slots] of byDay) {
            const sorted = slots.filter((s) => s.idx >= 0).sort((a, b) => a.idx - b.idx);
            let current: GridBlock | null = null;
            for (const s of sorted) {
                if (current && s.idx === current.startIdx + current.span && s.location === current.location) {
                    current.span += 1;
                } else if (!current || s.idx >= current.startIdx + current.span) {
                    current = {
                        course,
                        day,
                        startIdx: s.idx,
                        span: 1,
                        location: s.location,
                        buildingName: s.buildingName,
                        floorText: s.floorText,
                    };
                    blocks.push(current);
                }
            }
        }
    }
    return blocks;
}

export interface LaidBlock extends GridBlock {
    /** 0-based lane inside its overlap group. */
    lane: number;
    /** Lanes shown for its group (capped by maxLanes); each block takes 1/lanes of the day column. */
    lanes: number;
    /** Names of the other courses this block overlaps, for the 「與 X 重疊」 hint. */
    overlaps: string[];
}

/** Blocks of one day that overlap, directly or through a chain; drawn inside one rounded container. */
export interface OverlapGroup {
    key: string;
    day: Day;
    startIdx: number;
    span: number;
    lanes: number;
    /** Every course of the group in schedule order; no limit, so the 「+N」 list reaches them all. */
    courses: Course[];
    /** Course ids that overlap another course of the group. */
    overlapping: string[];
    /** Courses not drawn because their lane is past maxLanes. */
    hidden: number;
}

/** Lanes per day before folding the rest into 「+N」: 3 on wide screens, 2 on phones. */
export const MAX_LANES = 3;
export const MOBILE_MAX_LANES = 2;

const intersects = (a: GridBlock, b: GridBlock) =>
    a.day === b.day && a.startIdx < b.startIdx + b.span && b.startIdx < a.startIdx + a.span;

/**
 * Lays overlapping blocks side by side within their day column. Each overlap group gets the lowest free lane per
 * block; lanes past maxLanes are not drawn but stay listed in the group, which the grid shows behind a 「+N」 button.
 */
export function layoutBlocks(blocks: GridBlock[], maxLanes = MAX_LANES): { blocks: LaidBlock[]; groups: OverlapGroup[] } {
    const order = new Map<string, number>();
    blocks.forEach((b) => order.has(b.course.id) || order.set(b.course.id, order.size));
    const laid: LaidBlock[] = [];
    const groups: OverlapGroup[] = [];
    const sorted = [...blocks].sort((a, b) => a.day - b.day || a.startIdx - b.startIdx || b.span - a.span);

    let group: { block: GridBlock; lane: number }[] = [];
    let groupEnd = -1;
    const flush = () => {
        const lanes = Math.min(maxLanes, Math.max(1, ...group.map((g) => g.lane + 1)));
        let hidden = 0;
        const overlapping = new Set<string>();
        for (const { block, lane } of group) {
            const overlaps = group.filter((g) => g.block.course.id !== block.course.id && intersects(g.block, block)).map((g) => g.block.course.name);
            if (overlaps.length > 0) overlapping.add(block.course.id);
            if (lane >= maxLanes) {
                hidden += 1;
                continue;
            }
            laid.push({ ...block, lane, lanes, overlaps: [...new Set(overlaps)] });
        }
        if (group.length > 1) {
            const first = group[0]!.block;
            const courses = [...new Map(group.map((g) => [g.block.course.id, g.block.course])).values()].sort(
                (x, y) => order.get(x.id)! - order.get(y.id)!,
            );
            groups.push({
                key: `${first.day}-${first.startIdx}-${courses.map((c) => c.id).join('|')}`,
                day: first.day,
                startIdx: first.startIdx,
                span: groupEnd - first.startIdx,
                lanes,
                courses,
                overlapping: [...overlapping],
                hidden,
            });
        }
        group = [];
    };

    for (const block of sorted) {
        if (group.length > 0 && (block.day !== group[0]!.block.day || block.startIdx >= groupEnd)) flush();
        // Lowest lane not taken by a block still running at this start.
        const busy = new Set(group.filter((g) => g.block.startIdx + g.block.span > block.startIdx).map((g) => g.lane));
        let lane = 0;
        while (busy.has(lane)) lane += 1;
        group.push({ block, lane });
        groupEnd = group.length === 1 ? block.startIdx + block.span : Math.max(groupEnd, block.startIdx + block.span);
    }
    if (group.length > 0) flush();
    return { blocks: laid, groups };
}

/** Widest lane count per day, so a day with side-by-side courses can take a little more width. */
export function lanesByDay(groups: readonly OverlapGroup[]): Map<Day, number> {
    const out = new Map<Day, number>();
    for (const g of groups) out.set(g.day, Math.max(out.get(g.day) ?? 1, g.lanes));
    return out;
}

/** Pairs of scheduled courses whose times overlap; each pair counted once. */
export function overlapPairs(blocks: GridBlock[]): [Course, Course][] {
    const seen = new Set<string>();
    const pairs: [Course, Course][] = [];
    for (let i = 0; i < blocks.length; i++) {
        for (let j = i + 1; j < blocks.length; j++) {
            const a = blocks[i]!;
            const b = blocks[j]!;
            if (a.course.id === b.course.id || !intersects(a, b)) continue;
            const key = [a.course.id, b.course.id].sort().join('|');
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push([a.course, b.course]);
        }
    }
    return pairs;
}

/**
 * Courses in order, skipping any that shares a period with one kept before it: overlapping courses count once
 * (the first) in stress and commute, since a student can attend only one of them.
 */
export function withoutOverlaps(courses: readonly Course[]): Course[] {
    const taken = new Set<string>();
    const kept: Course[] = [];
    for (const c of courses) {
        const keys = c.timeSlots.map((s) => `${s.day}-${s.period}`);
        if (keys.some((k) => taken.has(k))) continue;
        keys.forEach((k) => taken.add(k));
        kept.push(c);
    }
    return kept;
}

import { withoutOverlaps } from './blocks';
import { campusGroup, manhattanMeters, resolveLocation, type ResolvedLocation } from './campusGis';
import { PERIODS, dayLabel, gapMinutes, periodIndex } from './periods';
import type { StressTier } from './stress';
import type { Course, Day } from './types';

/** Each floor climbed or descended counts as this many metres of walking. */
export const FLOOR_M = 15;
export const WALK_M_PER_MIN = 70;
/** Getting between the 和平 and 公館 campuses takes this long, whatever the buildings. */
export const CROSS_CAMPUS_MIN = 25;
/** Same building, different room: connected wings can still be a real walk. */
export const SAME_BUILDING_BONUS = 1;
/** Added when either room's floor cannot be parsed, as the floor difference is then counted as 0. */
export const UNKNOWN_FLOOR_PENALTY = 2;
/** A cross-campus move with at most this many free periods in between scores at least CROSS_CAMPUS_FLOOR_SCORE. */
export const CROSS_CAMPUS_FLOOR_MAX_EMPTY = 1;
export const CROSS_CAMPUS_FLOOR_SCORE = 55;
/** A cross-campus move from a morning class (ending period 3 or 4) into the first afternoon one (5 or 6) loses this much of the break to lunch. */
export const LUNCH_MIN = 30;
const MORNING_LAST: ReadonlySet<string> = new Set(['3', '4']);
const AFTERNOON_FIRST: ReadonlySet<string> = new Set(['5', '6']);
/** The total leans on the hardest move so one cross-campus dash is not averaged away by short hops. */
export const WORST_WEIGHT = 0.6;

/**
 * Needed time ÷ available time → score (0–100), as [ratio, score] points in ascending ratio.
 * Straight lines join the points; past the last point the score stays 100. A ratio of 1 or more means a normal walk is late.
 */
export const RATIO_CURVE: readonly (readonly [ratio: number, score: number])[] = [
    [0, 0],
    [0.1, 10],
    [0.2, 25],
    [0.35, 50],
    [0.6, 70],
    [1, 90],
    [1.5, 100],
];

/** Lowest first; a score belongs to the first tier it is below. */
export const COMMUTE_TIERS: StressTier[] = [
    { below: 25, slogan: '很近', tone: 'blue' },
    { below: 50, slogan: '走一下', tone: 'green' },
    { below: 75, slogan: '要小跑', tone: 'amber' },
    { below: Infinity, slogan: '多運動好', tone: 'red' },
];

/** One course's run of back-to-back periods in one room on one day. */
export interface Stop {
    courseId: string;
    day: Day;
    fromIdx: number;
    toIdx: number;
    location: string;
}

export interface Transition {
    day: Day;
    from: Stop;
    to: Stop;
    fromLoc: ResolvedLocation;
    toLoc: ResolvedLocation;
    /** Usable minutes: the break, less LUNCH_MIN when overLunch. */
    gapMin: number;
    emptyPeriods: number;
    overLunch: boolean;
    meters: number;
    floorDelta: number;
    floorUnknown: boolean;
    sameBuilding: boolean;
    crossCampus: boolean;
    needMin: number;
    ratio: number;
    late: boolean;
    score: number;
}

export interface CommuteResult {
    score: number;
    tier: StressTier;
    factors: { key: string; label: string; score: number }[];
    worst: Transition;
    transitions: Transition[];
    /** Sum of every scored move's flat Manhattan distance, in metres. */
    totalMeters: number;
    /** Moves skipped because a room is self-arranged, off-campus, or not in the building data. */
    unresolved: number;
}

export function ratioScore(ratio: number): number {
    const last = RATIO_CURVE[RATIO_CURVE.length - 1]!;
    if (ratio <= 0) return 0;
    if (ratio >= last[0]) return last[1];
    const i = RATIO_CURVE.findIndex(([r]) => r >= ratio);
    const [r0, s0] = RATIO_CURVE[i - 1]!;
    const [r1, s1] = RATIO_CURVE[i]!;
    return s0 + ((ratio - r0) / (r1 - r0)) * (s1 - s0);
}

export function commuteTier(score: number): StressTier {
    return COMMUTE_TIERS.find((t) => score < t.below) ?? COMMUTE_TIERS[COMMUTE_TIERS.length - 1]!;
}

/** Stops per day in period order; a course's consecutive periods in the same room merge into one stop. */
export function buildStops(courses: Course[]): Map<Day, Stop[]> {
    const byDay = new Map<Day, Stop[]>();
    const slots = courses
        .flatMap((c) => c.timeSlots.map((s) => ({ courseId: c.id, day: s.day, idx: periodIndex(s.period), location: s.location })))
        .sort((a, b) => a.day - b.day || a.idx - b.idx);
    for (const s of slots) {
        const list = byDay.get(s.day) ?? [];
        const prev = list[list.length - 1];
        if (prev?.courseId === s.courseId && prev.location === s.location && prev.toIdx + 1 === s.idx) {
            prev.toIdx = s.idx;
        } else {
            list.push({ courseId: s.courseId, day: s.day, fromIdx: s.idx, toIdx: s.idx, location: s.location });
        }
        byDay.set(s.day, list);
    }
    return byDay;
}

/** Scores the move between two stops; null when either room has no coordinates. */
export function transitionOf(from: Stop, to: Stop): Transition | null {
    const fromLoc = resolveLocation(from.location);
    const toLoc = resolveLocation(to.location);
    if (!fromLoc.coordinates || !toLoc.coordinates) return null;

    const emptyPeriods = to.fromIdx - from.toIdx - 1;
    const crossCampus = campusGroup(fromLoc.campus) !== campusGroup(toLoc.campus);
    const overLunch = crossCampus && MORNING_LAST.has(PERIODS[from.toIdx]!.id) && AFTERNOON_FIRST.has(PERIODS[to.fromIdx]!.id);
    const gapMin = Math.max(1, gapMinutes(from.toIdx, to.fromIdx) - (overLunch ? LUNCH_MIN : 0));
    const floorUnknown = fromLoc.floor === null || toLoc.floor === null;
    const floorDelta = floorUnknown ? 0 : Math.abs(fromLoc.floor! - toLoc.floor!);
    const sameBuilding = fromLoc.buildingId === toLoc.buildingId;
    const meters = manhattanMeters(fromLoc.coordinates, toLoc.coordinates);
    const needMin = crossCampus ? CROSS_CAMPUS_MIN : (meters + floorDelta * FLOOR_M) / WALK_M_PER_MIN;
    const ratio = needMin / gapMin;

    let score = ratioScore(ratio);
    if (crossCampus && emptyPeriods <= CROSS_CAMPUS_FLOOR_MAX_EMPTY) score = Math.max(score, CROSS_CAMPUS_FLOOR_SCORE);
    if (sameBuilding) score += SAME_BUILDING_BONUS;
    if (floorUnknown) score += UNKNOWN_FLOOR_PENALTY;

    return {
        day: from.day,
        from,
        to,
        fromLoc,
        toLoc,
        gapMin,
        emptyPeriods,
        overLunch,
        meters,
        floorDelta,
        floorUnknown,
        sameBuilding,
        crossCampus,
        needMin,
        ratio,
        late: ratio >= 1,
        score: Math.round(Math.min(100, score)),
    };
}

/** "週二 4→5 誠101 → Ｓ101" */
export function transitionLabel(t: Transition): string {
    const fromPeriod = PERIODS[t.from.toIdx]!.id;
    const toPeriod = PERIODS[t.to.fromIdx]!.id;
    return `週${dayLabel(t.day)} ${fromPeriod}→${toPeriod} ${t.fromLoc.roomName} → ${t.toLoc.roomName}`;
}

/** Every move between two different rooms on the same day; null when there is none that can be scored. */
export function computeCommute(courses: Course[]): CommuteResult | null {
    const transitions: Transition[] = [];
    let unresolved = 0;
    // Overlapping courses count once (the first), so a clash does not invent a move between them.
    for (const stops of buildStops(withoutOverlaps(courses)).values()) {
        for (let i = 1; i < stops.length; i++) {
            const from = stops[i - 1]!;
            const to = stops[i]!;
            if (from.location === to.location) continue;
            const t = transitionOf(from, to);
            if (t) transitions.push(t);
            else unresolved++;
        }
    }
    if (transitions.length === 0) return null;

    const worst = transitions.reduce((w, t) => (t.score > w.score ? t : w));
    const mean = transitions.reduce((s, t) => s + t.score, 0) / transitions.length;
    const score = Math.round(WORST_WEIGHT * worst.score + (1 - WORST_WEIGHT) * mean);
    const cross = transitions.filter((t) => t.crossCampus);
    const factors = [
        { key: 'worst', label: '最趕一段', score: worst.score },
        { key: 'mean', label: '平均轉換', score: Math.round(mean) },
        ...(cross.length > 0 ? [{ key: 'cross', label: '跨校區', score: Math.max(...cross.map((t) => t.score)) }] : []),
    ];
    const totalMeters = Math.round(transitions.reduce((s, t) => s + t.meters, 0));
    return { score, tier: commuteTier(score), factors, worst, transitions, totalMeters, unresolved };
}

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

import { toGridBlocks } from './blocks';
import { PERIODS, dayLabel, periodIndex } from './periods';
import type { Course, Day, Period } from './types';

export function describeSlots(course: Course): string {
  const blocks = toGridBlocks([course]).sort((a, b) => a.day - b.day || a.startIdx - b.startIdx);
  if (blocks.length === 0) return '時間未定';
  return blocks
    .map((b) => {
      const first = PERIODS[b.startIdx]?.id ?? '?';
      const last = PERIODS[b.startIdx + b.span - 1]?.id ?? first;
      return `週${dayLabel(b.day)} ${first === last ? first : `${first}–${last}`}`;
    })
    .join('、');
}

export interface SlotBlock {
  day: Day;
  first: Period;
  last: Period;
  start: string;
  end: string;
  location: string;
  buildingName?: string;
  floorText?: string;
}

/** Merges consecutive periods on the same day and in the same room into one block, ordered by day then time. */
export function slotBlocks(course: Course): SlotBlock[] {
  const slots = [...course.timeSlots].sort((a, b) => a.day - b.day || periodIndex(a.period) - periodIndex(b.period));
  const blocks: (SlotBlock & { lastIdx: number })[] = [];
  for (const s of slots) {
    const idx = periodIndex(s.period);
    const p = PERIODS[idx];
    if (!p) continue;
    const prev = blocks[blocks.length - 1];
    if (prev && prev.day === s.day && prev.location === s.location && prev.lastIdx + 1 === idx) {
      prev.last = s.period;
      prev.end = p.end;
      prev.lastIdx = idx;
    } else {
      blocks.push({
        day: s.day,
        first: s.period,
        last: s.period,
        start: p.start,
        end: p.end,
        location: s.location,
        buildingName: s.buildingName,
        floorText: s.floorText,
        lastIdx: idx,
      });
    }
  }
  return blocks.map(({ lastIdx: _, ...b }) => b);
}

export function describeLocations(course: Course): string {
  return [...new Set(course.timeSlots.map((s) => s.location).filter(Boolean))].join('、');
}

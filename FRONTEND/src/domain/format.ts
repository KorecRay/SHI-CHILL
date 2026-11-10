import { toGridBlocks } from './blocks';
import { PERIODS, dayLabel } from './periods';
import type { Course } from './types';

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

export function describeLocations(course: Course): string {
  return [...new Set(course.timeSlots.map((s) => s.location).filter(Boolean))].join('、');
}

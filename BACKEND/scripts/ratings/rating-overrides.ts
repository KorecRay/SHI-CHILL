import type { Semester } from '../../src/semesters.ts';
import type { RatingOverride } from './ratings.ts';

// serial_no is numbered per semester, so overrides are keyed by semester first.
export const RATING_OVERRIDES: Partial<Record<Semester, Record<string, RatingOverride>>> = {
  '115-1': {
    '3004': { difficulty: 3.0, exam_project: 2.5 },
  },
};

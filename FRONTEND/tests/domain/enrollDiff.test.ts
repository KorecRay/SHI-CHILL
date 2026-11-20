import { describe, expect, it } from 'vitest';
import { diffEnrollment, type EnrollCourseStatus, type EnrollStatus } from '../../src/domain/enroll';

const course = (courseId: string, over: Partial<EnrollCourseStatus> = {}): EnrollCourseStatus => ({
  courseId,
  strategy: 'fcfs',
  capacity: 50,
  taken: 10,
  outcome: null,
  inSchedule: true,
  held: false,
  ...over,
});
const status = (...courses: EnrollCourseStatus[]): EnrollStatus => ({ phase: 'phase1', courses });
const changes = (rows: ReturnType<typeof diffEnrollment>) => rows.map((r) => [r.courseId, r.change]);

describe('diffEnrollment', () => {
  it('adds a scheduled course the server does not hold', () => {
    const rows = diffEnrollment(['a'], status(course('a')));
    expect(rows).toEqual([
      { courseId: 'a', inSchedule: true, held: false, lastOutcome: null, change: 'add', strategy: 'fcfs', capacity: 50, taken: 10 },
    ]);
  });

  it('drops a held course that left the schedule, keeping its server outcome', () => {
    const rows = diffEnrollment([], status(course('a', { outcome: 'enrolled', held: true })));
    expect(rows).toEqual([
      { courseId: 'a', inSchedule: false, held: true, lastOutcome: 'enrolled', change: 'drop', strategy: 'fcfs', capacity: 50, taken: 10 },
    ]);
  });

  it('is in sync when a held course is still scheduled, even after removing and re-adding it locally', () => {
    // The server last saw it out of the schedule; the live schedule has it back.
    const s = status(course('a', { outcome: 'enrolled', held: true, inSchedule: false }), course('b', { outcome: 'lottery_registered', held: true }));
    expect(changes(diffEnrollment(['a', 'b'], s))).toEqual([
      ['a', null],
      ['b', null],
    ]);
  });

  it('adds again a course that came back full and is still scheduled', () => {
    const rows = diffEnrollment(['a'], status(course('a', { outcome: 'full', taken: 50 })));
    expect(rows[0]).toMatchObject({ change: 'add', lastOutcome: 'full', held: false });
  });

  it('leaves out a course neither scheduled nor held', () => {
    expect(diffEnrollment([], status(course('a', { outcome: 'full', inSchedule: false })))).toEqual([]);
  });

  it('lists a course added after the last fetch as add with unknown seats, schedule order first, then drops', () => {
    const rows = diffEnrollment(['new', 'a'], status(course('gone', { held: true, outcome: 'enrolled' }), course('a', { held: true })));
    expect(changes(rows)).toEqual([
      ['new', 'add'],
      ['a', null],
      ['gone', 'drop'],
    ]);
    expect(rows[0]).toMatchObject({ capacity: null, taken: null, strategy: null, lastOutcome: null });
  });

  it('treats a missing status as nothing held', () => {
    expect(changes(diffEnrollment(['a', 'a'], null))).toEqual([['a', 'add']]);
  });
});

import { describe, expect, it } from 'vitest';
import { computeProgress, countCourses, remaining, type CurriculumMap, type MapCourse } from '../../src/domain/creditMap';
import type { Course } from '../../src/domain/types';

const mc = (code: string, section: MapCourse['section'], credits = 3): MapCourse => ({
  code,
  name: code,
  credits,
  section,
  groupPath: '',
  groupName: '',
  remarks: '',
});

const MAP: CurriculumMap = {
  deptCode: 'SU47',
  deptName: '資工系',
  year: '115',
  required: { common: 4, deptRequired: 6, deptElective: 3, free: 2, total: 15 },
  commonGroups: [],
  courses: [mc('REQ1', 'dept_required'), mc('REQ2', 'dept_required'), mc('REQ3', 'dept_required'), mc('ELE1', 'dept_elective'), mc('ELE2', 'dept_elective'), mc('FREE1', 'free_elective', 2)],
};

const course = (code: string, type: string, credits = 2): Course => ({
  id: code.toLowerCase(),
  code,
  name: code,
  dept: '資工系（學）',
  teacher: '',
  credits,
  type,
  timeSlots: [],
  rating: null,
});

const empty = { takenCodes: [], custom: [] };

describe('computeProgress bucketing', () => {
  it('rule 1–2: map section by code wins over the course type', () => {
    const p = computeProgress(MAP, empty, [course('REQ1', '選修', 3), course('ELE1', '通識', 3)]);
    expect(p.deptRequired).toEqual({ required: 6, done: 0, inProgress: 3 });
    expect(p.deptElective).toEqual({ required: 3, done: 0, inProgress: 3 });
    expect(p.common.inProgress).toBe(0);
  });

  it('rule 3: 通識, 共同 and 體育 count as common', () => {
    const p = computeProgress(MAP, empty, [course('01UG001', '通識', 2), course('00UP001', '體育', 0), course('00UA7A1', '共同', 2)]);
    expect(p.common).toEqual({ required: 4, done: 0, inProgress: 4 });
  });

  it('rule 4: anything else, including a map free_elective code, is free elective', () => {
    const p = computeProgress(MAP, empty, [course('X1', '選修', 2), course('FREE1', '必修', 2)]);
    expect(p.free).toEqual({ required: 2, done: 0, inProgress: 4 });
  });

  it('rule 5: custom entries use their own bucket and count as done', () => {
    const p = computeProgress(
      MAP,
      { takenCodes: [], custom: [{ id: '1', name: '網球', credits: 2, bucket: 'free' }, { id: '2', name: '國文', credits: 2, bucket: 'common' }] },
      [],
    );
    expect(p.free.done).toBe(2);
    expect(p.common.done).toBe(2);
  });

  it('taken map codes use the map credits and count as done', () => {
    const p = computeProgress(MAP, { takenCodes: ['REQ1', 'UNKNOWN'], custom: [] }, []);
    expect(p.deptRequired.done).toBe(3);
    expect(p.total.done).toBe(3);
  });
});

describe('computeProgress overflow (rule 6) and total (rule 7)', () => {
  it('moves done and in-progress credits beyond a target into free elective, done first', () => {
    // 3 required courses × 3 = 9 against a target of 6: 2 taken (6 done) + 1 scheduled (3 in progress) overflows.
    const p = computeProgress(MAP, { takenCodes: ['REQ1', 'REQ2'], custom: [] }, [course('REQ3', '必修', 3)]);
    expect(p.deptRequired).toEqual({ required: 6, done: 6, inProgress: 0 });
    expect(p.free).toEqual({ required: 2, done: 0, inProgress: 3 });
  });

  it('overflow of done credits stays done in free elective', () => {
    const p = computeProgress(MAP, { takenCodes: ['ELE1', 'ELE2'], custom: [] }, []);
    expect(p.deptElective).toEqual({ required: 3, done: 3, inProgress: 0 });
    expect(p.free.done).toBe(3);
  });

  it('in-progress only fills the gap left by done credits', () => {
    const p = computeProgress(MAP, { takenCodes: ['REQ1'], custom: [] }, [course('REQ2', '必修', 3), course('REQ3', '必修', 3)]);
    expect(p.deptRequired).toEqual({ required: 6, done: 3, inProgress: 3 });
    expect(p.free.inProgress).toBe(3);
  });

  it('total is the sum of the four buckets against the graduation minimum', () => {
    const p = computeProgress(
      MAP,
      { takenCodes: ['REQ1', 'REQ2', 'REQ3'], custom: [{ id: '1', name: '網球', credits: 2, bucket: 'free' }] },
      [course('GE1', '通識', 2)],
    );
    expect(p.total).toEqual({ required: 15, done: 11, inProgress: 2 });
    expect(remaining(p.total)).toBe(2);
  });
});

describe('each course counts once', () => {
  it('a taken code that is also scheduled counts only as done', () => {
    const p = computeProgress(MAP, { takenCodes: ['REQ1'], custom: [] }, [course('REQ1', '必修', 3)]);
    expect(p.deptRequired).toEqual({ required: 6, done: 3, inProgress: 0 });
    expect(p.total.inProgress).toBe(0);
  });

  it('two scheduled sections of one code and a repeated taken code count once', () => {
    const counted = countCourses(MAP, { takenCodes: ['REQ1', 'REQ1'], custom: [] }, [course('X1', '選修'), { ...course('X1', '選修'), id: 'x1-b' }]);
    expect(counted.map((c) => [c.key, c.state])).toEqual([
      ['REQ1', 'done'],
      ['X1', 'inProgress'],
    ]);
  });
});

describe('without a map', () => {
  it('has no targets and no overflow, only the type-based split', () => {
    const p = computeProgress(null, { takenCodes: ['REQ1'], custom: [{ id: '1', name: '網球', credits: 2, bucket: 'free' }] }, [course('GE1', '通識', 2), course('X1', '必修', 3)]);
    expect(p.common).toEqual({ required: null, done: 0, inProgress: 2 });
    expect(p.deptRequired).toEqual({ required: null, done: 0, inProgress: 0 });
    expect(p.free).toEqual({ required: null, done: 2, inProgress: 3 });
    expect(p.total).toEqual({ required: null, done: 2, inProgress: 5 });
    expect(remaining(p.total)).toBeNull();
  });
});

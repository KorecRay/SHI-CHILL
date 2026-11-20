import { describe, expect, it } from 'vitest';
import { COMMON_PARTS, GE_AREAS, GE_PREFIX_AREA, commonSlotOf } from '../../src/domain/commonCredits';
import { commonBreakdown, computeProgress, type CurriculumMap, type CustomCourse } from '../../src/domain/creditMap';
import type { Course } from '../../src/domain/types';

const MAP: CurriculumMap = {
  deptCode: 'SU47',
  deptName: '資工系',
  year: '115',
  required: { common: 32, deptRequired: 15, deptElective: 54, free: 27, total: 128 },
  commonGroups: [],
  courses: [],
};

let n = 0;
const course = (code: string, type: string, credits = 2, name = code): Course => ({
  id: `c${++n}`,
  code,
  name,
  dept: '',
  teacher: '',
  credits,
  type,
  timeSlots: [],
  rating: null,
});
const custom = (name: string, credits: number, slot?: CustomCourse['slot']): CustomCourse => ({
  id: `x${++n}`,
  name,
  credits,
  bucket: 'common',
  ...(slot ? { slot } : {}),
});
const done = (...c: CustomCourse[]) => ({ takenCodes: [], custom: c });
const none = { takenCodes: [], custom: [] };

describe('commonSlotOf', () => {
  it('sorts 共同科 by code: 00UA is Chinese, 00UB is English', () => {
    expect(commonSlotOf({ code: '00UA7A1', name: '中文閱讀與思辨', type: '共同' })).toBe('chinese');
    expect(commonSlotOf({ code: '00UA744', name: '基礎華語（一）', type: '共同' })).toBe('chinese');
    expect(commonSlotOf({ code: '00UB9C1', name: '英文（三）：科技英文', type: '共同' })).toBe('english');
  });

  it('PE is 體育, and GE goes to its area by the first two code characters', () => {
    expect(commonSlotOf({ code: '00UP001', name: '排球', type: '體育' })).toBe('pe');
    const area = (code: string) => commonSlotOf({ code, name: 'x', type: '通識' });
    expect(['01UG003', '02UG001', '03UG001', '04UG001', '05UG001', '06UG001'].map(area)).toEqual([
      'ge:humanities',
      'ge:humanities',
      'ge:social',
      'ge:social',
      'ge:logic',
      'ge:natural',
    ]);
    expect(['0AUG001', '0HUG001', '0NUG001', '0SUG001'].map(area)).toEqual(['ge:cross', 'ge:cross', 'ge:cross', 'ge:cross']);
    expect(area('9ZUG001')).toBe('ge:other');
  });

  it('a 自主學習 course is self-study whatever its code', () => {
    expect(commonSlotOf({ code: '0SUG050', name: '自主學習：專題探究', type: '通識' })).toBe('ge:selfStudy');
  });

  it('anything else is not common', () => {
    expect(commonSlotOf({ code: 'CSU0001', name: '程式設計', type: '必修' })).toBeNull();
  });

  it('the rule tables match the 115 curriculum maps', () => {
    expect(Object.values(COMMON_PARTS).map((p) => [p.label, p.min])).toEqual([
      ['中文', 4],
      ['英文', 6],
      ['通識', 18],
      ['體育', 4],
    ]);
    expect(GE_AREAS.selfStudy.max).toBe(4);
    expect(GE_PREFIX_AREA['05']).toBe('logic');
  });
});

describe('common breakdown and overflow', () => {
  it('splits scheduled common courses into parts and GE areas', () => {
    const scheduled = [course('00UA7A1', '共同'), course('00UB7A1', '共同'), course('01UG003', '通識'), course('06UG001', '通識'), course('00UP001', '體育', 1)];
    const b = commonBreakdown(MAP, none, scheduled);
    expect(b.parts.chinese).toEqual({ required: 4, done: 0, inProgress: 2 });
    expect(b.parts.english).toEqual({ required: 6, done: 0, inProgress: 2 });
    expect(b.parts.ge).toEqual({ required: 18, done: 0, inProgress: 4 });
    expect(b.parts.pe).toEqual({ required: 4, done: 0, inProgress: 1 });
    expect(b.areas.humanities).toEqual({ required: 2, done: 0, inProgress: 2 });
    expect(b.areas.natural).toEqual({ required: 2, done: 0, inProgress: 2 });
    expect(b.areas.social).toEqual({ required: 2, done: 0, inProgress: 0 });
  });

  it('credits beyond a part minimum flow to free elective', () => {
    const p = computeProgress(MAP, done(custom('中文A', 4, 'chinese'), custom('中文B', 2, 'chinese'), custom('體育', 5, 'pe')), []);
    expect(p.common.done).toBe(8);
    expect(p.free.done).toBe(3);
  });

  it('self-study counts at most 4 toward GE; the rest is free elective', () => {
    const p = computeProgress(MAP, done(custom('自主一', 4, 'ge:selfStudy'), custom('自主二', 2, 'ge:selfStudy')), []);
    expect(commonBreakdown(MAP, done(custom('自主一', 4, 'ge:selfStudy'), custom('自主二', 2, 'ge:selfStudy')), []).areas.selfStudy).toEqual({
      required: null,
      max: 4,
      done: 4,
      inProgress: 0,
    });
    expect(p.common.done).toBe(4);
    expect(p.free.done).toBe(2);
  });

  it('GE beyond 18 flows to free elective, and area minimums do not cap', () => {
    const many = Array.from({ length: 10 }, (_, i) => custom(`人文${i}`, 2, 'ge:humanities'));
    const b = commonBreakdown(MAP, done(...many), []);
    expect(b.areas.humanities.done).toBe(20);
    expect(b.parts.ge.done).toBe(18);
    expect(computeProgress(MAP, done(...many), []).free.done).toBe(2);
  });

  it('a common custom entry without a part still counts toward the common total', () => {
    const p = computeProgress(MAP, done(custom('舊紀錄', 2)), []);
    expect(p.common.done).toBe(2);
    expect(commonBreakdown(MAP, done(custom('舊紀錄', 2)), []).unassigned).toEqual({ done: 2, inProgress: 0 });
  });

  it('a map that lists 0 common credits still uses the 32-credit rule', () => {
    const p = computeProgress({ ...MAP, required: { ...MAP.required, common: 0 } }, done(custom('中文A', 4, 'chinese')), []);
    expect(p.common).toEqual({ required: 32, done: 4, inProgress: 0 });
    expect(p.free.done).toBe(0);
  });
});

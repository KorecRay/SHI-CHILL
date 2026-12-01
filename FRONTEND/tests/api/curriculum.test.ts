import { describe, expect, it } from 'vitest';
import { parseCredits, parseCurriculum } from '../../src/api/curriculum';

describe('parseCurriculum', () => {
  it('parses the map and drops courses without a code', () => {
    const m = parseCurriculum({
      deptCode: 'SU47',
      deptName: '資訊工程學系',
      year: '115',
      required: { common: 32, deptRequired: 15, deptElective: 54, free: 27, total: 128 },
      commonGroups: ['國文 4 學分', '', 3],
      courses: [
        { code: 'CSU0001', name: '程式設計（一）', credits: 3, section: 'dept_required', groupPath: '一年級', groupName: '必修', remarks: null },
        { code: 'CSU0101', name: '演算法', credits: 3, section: 'weird', groupPath: '', groupName: '', remarks: '' },
        { name: '沒有課號' },
      ],
    });
    expect(m.required).toEqual({ common: 32, deptRequired: 15, deptElective: 54, free: 27, total: 128 });
    expect(m.commonGroups).toEqual(['國文 4 學分']);
    expect(m.courses.map((c) => [c.code, c.section, c.remarks])).toEqual([
      ['CSU0001', 'dept_required', ''],
      ['CSU0101', 'free_elective', ''],
    ]);
  });

  it('survives a non-object body', () => {
    const m = parseCurriculum(null);
    expect(m.required.total).toBe(0);
    expect(m.courses).toEqual([]);
  });
});

describe('parseCredits', () => {
  it('dedupes codes, clamps credits, defaults an unknown bucket to free and drops unnamed entries', () => {
    const r = parseCredits({
      takenCodes: ['A', 'A', '', 5, 'B'],
      custom: [
        { id: '1', name: '網球', credits: 2, bucket: 'free' },
        { id: '2', name: '大物', credits: 99, bucket: 'nope' },
        { id: '3', name: '', credits: 1, bucket: 'free' },
      ],
      version: 4,
    });
    expect(r.takenCodes).toEqual(['A', 'B']);
    expect(r.custom).toEqual([
      { id: '1', name: '網球', credits: 2, bucket: 'free' },
      { id: '2', name: '大物', credits: 20, bucket: 'free' },
    ]);
    expect(r.version).toBe(4);
  });

  it('keeps a known common slot, and drops a slot that is unknown or on a non-common entry', () => {
    const r = parseCredits({
      takenCodes: [],
      custom: [
        { id: '1', name: '中文', credits: 2, bucket: 'common', slot: 'chinese' },
        { id: '2', name: '人文', credits: 2, bucket: 'common', slot: 'ge:humanities' },
        { id: '3', name: '亂填', credits: 2, bucket: 'common', slot: 'ge:moon' },
        { id: '4', name: '網球', credits: 2, bucket: 'free', slot: 'pe' },
      ],
      version: 1,
    });
    expect(r.custom.map((c) => c.slot)).toEqual(['chinese', 'ge:humanities', undefined, undefined]);
    expect('slot' in r.custom[3]!).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { parseRosterRow } from '../../src/admin/api';
import { drawLabel } from '../../src/admin/pages/RosterPage';
import { parseEnrollResults } from '../../src/api/enroll';
import { collectAlerts } from '../../src/domain/alerts';
import { lanesByDay, layoutBlocks, MAX_LANES, MOBILE_MAX_LANES, overlapPairs, toGridBlocks, withoutOverlaps } from '../../src/domain/blocks';
import { computeCommute } from '../../src/domain/commute';
import { COURSE_OUTCOMES, groupOverlaps, resultView, STATUS_VIEW } from '../../src/domain/enroll';
import { computeStress } from '../../src/domain/stress';
import type { Course, Day, Period } from '../../src/domain/types';

const course = (id: string, slots: [Day, Period][], credits = 2): Course => ({
  id,
  code: `C${id}`,
  name: `課${id}`,
  dept: '資工系（學）',
  teacher: '',
  credits,
  type: '通識',
  timeSlots: slots.map(([day, period]) => ({ day, period, location: '' })),
  rating: null,
});

describe('side-by-side layout', () => {
  it('keeps a lone block full width with no group', () => {
    const { blocks, groups } = layoutBlocks(toGridBlocks([course('a', [[1, '1'], [1, '2']])]));
    expect(blocks.map((b) => [b.lane, b.lanes, b.overlaps])).toEqual([[0, 1, []]]);
    expect(groups).toEqual([]);
  });

  it('splits overlapping blocks into lanes inside one group container', () => {
    const { blocks, groups } = layoutBlocks(toGridBlocks([course('a', [[1, '1'], [1, '2']]), course('b', [[1, '2']])]));
    const byId = Object.fromEntries(blocks.map((b) => [b.course.id, b]));
    expect([byId.a?.lane, byId.b?.lane, byId.a?.lanes, byId.b?.lanes]).toEqual([0, 1, 2, 2]);
    expect(byId.a?.overlaps).toEqual(['課b']);
    expect(byId.b?.overlaps).toEqual(['課a']);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ day: 1, startIdx: byId.a?.startIdx, span: 2, lanes: 2, hidden: 0 });
    expect(groups[0]!.overlapping.sort()).toEqual(['a', 'b']);
  });

  it('draws at most 3 lanes and lists every course of the group for +N', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => course(id, [[2, '3']]));
    const { blocks, groups } = layoutBlocks(toGridBlocks(many));
    expect(blocks).toHaveLength(MAX_LANES);
    expect(blocks.every((b) => b.lanes === 3)).toBe(true);
    expect(groups[0]).toMatchObject({ lanes: 3, hidden: 2 });
    expect(groups[0]!.courses.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('draws at most 2 lanes on a phone and hides the rest', () => {
    const many = ['a', 'b', 'c', 'd'].map((id) => course(id, [[3, '5']]));
    const { blocks, groups } = layoutBlocks(toGridBlocks(many), MOBILE_MAX_LANES);
    expect(blocks).toHaveLength(2);
    expect(groups[0]).toMatchObject({ lanes: 2, hidden: 2 });
    expect(groups[0]!.courses).toHaveLength(4);
  });

  it('reuses a lane once the earlier block has ended; the group spans the whole chain', () => {
    const { blocks, groups } = layoutBlocks(
      toGridBlocks([course('a', [[1, '1'], [1, '2']]), course('b', [[1, '2'], [1, '3']]), course('c', [[1, '3']]), course('d', [[2, '1']])]),
    );
    const byId = Object.fromEntries(blocks.map((b) => [b.course.id, b]));
    expect([byId.a?.lane, byId.b?.lane, byId.c?.lane]).toEqual([0, 1, 0]);
    expect(byId.d).toMatchObject({ lane: 0, lanes: 1 });
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ day: 1, span: 3, courses: [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' }), expect.objectContaining({ id: 'c' })] });
  });

  it('widens only days with side-by-side lanes', () => {
    const { groups } = layoutBlocks(toGridBlocks([course('a', [[1, '1']]), course('b', [[1, '1']]), course('c', [[4, '1']])]));
    const lanes = lanesByDay(groups);
    expect(lanes.get(1)).toBe(2);
    expect(lanes.has(4)).toBe(false);
  });
});

describe('overlap alert and counting once', () => {
  const a = course('a', [[1, '1'], [1, '2']], 3);
  const b = course('b', [[1, '2']], 2);
  const c = course('c', [[3, '5']], 2);

  it('counts each overlapping pair once', () => {
    expect(overlapPairs(toGridBlocks([a, b, c])).map(([x, y]) => [x.id, y.id])).toEqual([['a', 'b']]);
  });

  it('adds a caution with the number of pairs', () => {
    const alert = collectAlerts({ courses: [a, b, c], totalCredits: 7, holdingCount: 0, majorDept: '資工系（學）' }).find((x) => x.id === 'overlap');
    expect(alert).toMatchObject({ level: 'caution', title: '1 組課程時間重疊，選課時依優先順序處理' });
    expect(collectAlerts({ courses: [a, c], totalCredits: 5, holdingCount: 0, majorDept: '資工系（學）' }).some((x) => x.id === 'overlap')).toBe(false);
  });

  it('keeps the first of overlapping courses', () => {
    expect(withoutOverlaps([a, b, c]).map((x) => x.id)).toEqual(['a', 'c']);
    expect(withoutOverlaps([b, a, c]).map((x) => x.id)).toEqual(['b', 'c']);
  });

  it('stress ignores the overlapped course credits', () => {
    expect(computeStress({ courses: [a, b, c], totalCredits: 7 })?.score).toBe(computeStress({ courses: [a, c], totalCredits: 5 })?.score);
  });

  it('commute does not add a move between overlapping courses', () => {
    expect(computeCommute([a, b, c])).toEqual(computeCommute([a, c]));
  });
});

describe('conflict outcome', () => {
  it('is a known enrol outcome with its own label', () => {
    expect(COURSE_OUTCOMES).toContain('conflict');
    expect(STATUS_VIEW.conflict.label).toBe('衝堂未選上');
  });

  it('reads per kind on the results page', () => {
    const r = parseEnrollResults({
      phase: 'lottery',
      drawnAt: 1,
      items: [
        { courseId: '1', code: 'A', name: 'A', kind: 'lottery', outcome: 'conflict' },
        { courseId: '2', code: 'B', name: 'B', kind: 'fcfs', outcome: 'conflict' },
      ],
    });
    expect(r.items.map((i) => resultView(i).label)).toEqual(['因衝堂未分配', '衝堂未選上']);
  });

  it('admin roster shows 衝堂讓出 for reason conflict', () => {
    const row = parseRosterRow({ userId: 'u', ts: 1, won: false, reason: 'conflict' });
    expect(row.reason).toBe('conflict');
    expect(drawLabel(row)).toBe('衝堂讓出');
    expect(drawLabel(parseRosterRow({ userId: 'u', ts: 1, won: true, reason: 'won' }))).toBe('中籤');
    expect(drawLabel(parseRosterRow({ userId: 'u', ts: 1 }))).toBe('');
    expect(() => parseRosterRow({ userId: 'u', ts: 1, reason: 'other' })).toThrow('roster.reason');
  });

  it('groups overlapping rows together on the enrol page', () => {
    const rows = [{ courseId: 'a' }, { courseId: 'c' }, { courseId: 'b' }];
    const g = groupOverlaps(rows, [course('a', [[1, '1']]), course('b', [[1, '1']]), course('c', [[2, '1']])]);
    expect(g.rows.map((r) => r.courseId)).toEqual(['a', 'b', 'c']);
    expect(g.overlapsOf).toEqual({ a: ['b'], b: ['a'] });
  });
});

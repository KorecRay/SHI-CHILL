import { describe, expect, it } from 'vitest';
import { AdminParseError, courseLabel, parseCourse, parseDraw, parseDrawResult, parseOverview, parseRosterRow, parseStrictPage } from '../../src/admin/api';
import { formatMs, loadItems } from '../../src/admin/format';
import { parseEnrollResults } from '../../src/api/enroll';
import { RESULT_VIEW } from '../../src/domain/enroll';

describe('student results', () => {
  it('maps each outcome to its label', () => {
    const r = parseEnrollResults({
      phase: 'lottery',
      drawnAt: 1_700_000_000_000,
      items: [
        { courseId: '0308', code: 'FPU0012', name: '運動生理學', kind: 'fcfs', outcome: 'enrolled' },
        { courseId: '0001', code: '0SUG538', name: '大學入門', kind: 'lottery', outcome: 'won' },
        { courseId: '1167', code: '0SUG526', name: '大學入門', kind: 'lottery', outcome: 'lost' },
        { courseId: '1204', code: '', name: '大學入門', kind: 'lottery', outcome: 'pending' },
        { courseId: '9999', code: 'X', name: 'X', kind: 'lottery', outcome: 'refunded' },
      ],
    });
    expect(r.phase).toBe('lottery');
    expect(r.drawnAt).toBe(1_700_000_000_000);
    expect(r.items.map((i) => RESULT_VIEW[i.outcome].label)).toEqual(['已選上', '中籤', '未中籤', '等待開獎', '狀態不明']);
  });

  it('treats a missing draw time as not drawn and an unknown kind as first-come', () => {
    const r = parseEnrollResults({ phase: 'phase1', drawnAt: null, items: [{ courseId: 'a', kind: '???', outcome: 'enrolled' }, { name: 'no id' }] });
    expect(r.drawnAt).toBeNull();
    expect(r.items).toEqual([{ courseId: 'a', code: '', name: '', kind: 'fcfs', outcome: 'enrolled' }]);
  });

  it('survives a non-object body', () => {
    expect(parseEnrollResults(null)).toEqual({ phase: 'closed', drawnAt: null, items: [] });
  });
});

describe('overview load format', () => {
  it('formats the decide time with a unit, one decimal under 10 ms', () => {
    expect(formatMs(null)).toBe('—');
    expect(formatMs(0)).toBe('0.0 ms');
    expect(formatMs(3.456)).toBe('3.5 ms');
    expect(formatMs(42.6)).toBe('43 ms');
  });

  it('lists the five counters in order with separators', () => {
    const items = loadItems({ queued: 0, accepted1m: 1234, accepted5m: 5, cooldownRejected5m: 2, avgDecideMs5m: 1.25 });
    expect(items.map((i) => [i.label, i.value])).toEqual([
      ['排隊中', '0'],
      ['近 1 分鐘受理', '1,234'],
      ['近 5 分鐘受理', '5'],
      ['近 5 分鐘被冷卻擋下', '2'],
      ['平均判定時間（5 分鐘）', '1.3 ms'],
    ]);
  });
});

const LOAD = { queued: 1, accepted1m: 2, accepted5m: 3, cooldownRejected5m: 4, avgDecideMs5m: null };
const DRAW = { drawId: 'd1', drawnAt: 1_700_000_000_000, courses: 1, entries: 2, winners: 1 };
const OVERVIEW = {
  semester: '115-1',
  phase: 'lottery',
  cooldownMinutes: 0,
  submittedUsers: 4,
  seats: 3,
  lotteryEntries: 2,
  lotteryCourses: 1,
  load: LOAD,
  lottery: DRAW,
};

describe('strict overview and lottery parsing', () => {
  it('parses the confirmed overview shape', () => {
    const o = parseOverview(OVERVIEW);
    expect(o).toEqual({ phase: 'lottery', cooldownMinutes: 0, submittedUsers: 4, seats: 3, lotteryEntries: 2, lotteryCourses: 1, load: LOAD, lottery: DRAW });
    expect(parseOverview({ ...OVERVIEW, lottery: null }).lottery).toBeNull();
  });

  it('rejects counters nested under stats, a missing load field, an unknown phase or a missing lottery key', () => {
    const { submittedUsers, ...rest } = OVERVIEW;
    expect(() => parseOverview({ ...rest, stats: { submittedUsers } })).toThrow('overview.submittedUsers');
    expect(() => parseOverview({ ...OVERVIEW, load: { ...LOAD, accepted5m: undefined } })).toThrow('overview.load.accepted5m');
    expect(() => parseOverview({ ...OVERVIEW, load: { ...LOAD, avgDecideMs5m: '3' } })).toThrow('overview.load.avgDecideMs5m');
    expect(() => parseOverview({ ...OVERVIEW, phase: 'weird' })).toThrow('overview.phase');
    const { lottery: _drop, ...noLottery } = OVERVIEW;
    expect(() => parseOverview(noLottery)).toThrow(AdminParseError);
  });

  it('reads GET /lottery as a draw or null, and rejects a partial draw', () => {
    expect(parseDraw(null)).toBeNull();
    expect(parseDraw(DRAW)).toEqual(DRAW);
    expect(() => parseDraw({ courses: 1 })).toThrow('lottery.drawId');
    expect(() => parseDraw({ ...DRAW, drawnAt: null })).toThrow('lottery.drawnAt');
  });

  it('reads the draw response without a time', () => {
    expect(parseDrawResult({ drawId: 'x', courses: 2, entries: 5, winners: 2 })).toEqual({ drawId: 'x', courses: 2, entries: 5, winners: 2 });
    expect(() => parseDrawResult({ drawId: 'x', courses: 2, entries: 5 })).toThrow('draw.winners');
  });
});

describe('strict courses and roster', () => {
  const COURSE = { courseId: '0308', code: 'FPU0012', serial: '0308', name: '運動生理學', dept: '競技系', count: 60, capacity: 60 };

  it('shows 課號 · 開課序號 · 課名 and skips empty parts', () => {
    expect(courseLabel(parseCourse(COURSE))).toBe('FPU0012 · 0308 · 運動生理學');
    expect(courseLabel({ code: '', serial: '0308', name: '運動生理學' })).toBe('0308 · 運動生理學');
  });

  it('no longer falls back to department or courseId', () => {
    const { dept: _d, ...noDept } = COURSE;
    expect(() => parseCourse({ ...noDept, department: '競技系' })).toThrow('course.dept');
    const { serial: _s, ...noSerial } = COURSE;
    expect(() => parseCourse(noSerial)).toThrow('course.serial');
  });

  it('fails the whole page when one item is bad', () => {
    const page = { items: [COURSE, { ...COURSE, count: '1' }], total: 2, offset: 0, limit: 10 };
    expect(() => parseStrictPage(page, 'courses', parseCourse)).toThrow('courses.items[1].count');
    expect(parseStrictPage({ ...page, items: [COURSE] }, 'courses', parseCourse).items).toHaveLength(1);
  });

  it('reads won only as a boolean; absent means not drawn', () => {
    const row = { userId: 'u', studentId: '41547002s', name: 'A', majorDept: 'X', ts: 5 };
    expect(parseRosterRow({ ...row, won: true }).won).toBe(true);
    expect(parseRosterRow({ ...row, won: false }).won).toBe(false);
    expect(parseRosterRow(row).won).toBeNull();
    expect(() => parseRosterRow({ ...row, won: 1 })).toThrow('roster.won');
    expect(parseRosterRow({ ...row, studentId: null }).studentId).toBe('');
    expect(parseRosterRow({ ...row, pool: 'general' })).toMatchObject({ studentId: '41547002S', pool: 'general', ts: 5 });
  });
});

import { describe, expect, it } from 'vitest';
import { AdminParseError, parseStudent } from '../../src/admin/api';
import { csvField, toCsv } from '../../src/admin/csv';
import { describeAudit } from '../../src/admin/pages/AuditPage';
import { rosterColumns } from '../../src/admin/pages/RosterPage';
import { isStudentId, normalizeStudentId } from '../../src/api/auth';
import { parseEnrollStatus } from '../../src/api/enroll';
import { cooldownLeft, formatCooldown, isOpenPhase } from '../../src/domain/enroll';

describe('student id', () => {
  it('accepts degree 4/6/8, seven digits and a letter, any case', () => {
    for (const ok of ['41547002S', '61547002s', '81500001A', ' 41547002S ']) expect(isStudentId(ok)).toBe(true);
  });

  it('rejects a wrong degree digit, length, or a missing/extra letter', () => {
    for (const bad of ['51547002S', '1547002S', '415470022S', '41547002', '41547002SS', '4154700AS', '']) expect(isStudentId(bad)).toBe(false);
  });

  it('normalizes to trimmed upper case', () => {
    expect(normalizeStudentId(' 41547002s ')).toBe('41547002S');
  });
});

describe('cooldown countdown', () => {
  const now = 1_000_000;
  it('is 0 without a cooldown or once it has passed', () => {
    expect(cooldownLeft(null, now)).toBe(0);
    expect(cooldownLeft(now, now)).toBe(0);
    expect(cooldownLeft(now - 5000, now)).toBe(0);
  });

  it('rounds up, so a fraction of a second left still blocks', () => {
    expect(cooldownLeft(now + 1, now)).toBe(1);
    expect(cooldownLeft(now + 1000, now)).toBe(1);
    expect(cooldownLeft(now + 1001, now)).toBe(2);
    expect(cooldownLeft(now + 600_000, now)).toBe(600);
  });

  it('formats minutes and seconds', () => {
    expect(formatCooldown(600)).toBe('10 分 0 秒');
    expect(formatCooldown(125)).toBe('2 分 5 秒');
    expect(formatCooldown(59)).toBe('59 秒');
  });
});

describe('lottery phase and cooldownUntil in the status', () => {
  it('parses the lottery phase, which is not open for submits', () => {
    const s = parseEnrollStatus({ phase: 'lottery', courses: [], cooldownUntil: 1_700_000_000_000 });
    expect(s.phase).toBe('lottery');
    expect(isOpenPhase(s.phase)).toBe(false);
    expect(s.cooldownUntil).toBe(1_700_000_000_000);
    expect(isOpenPhase('phase1')).toBe(true);
    expect(isOpenPhase('phase2')).toBe(true);
  });

  it('treats a missing or bad cooldownUntil as none', () => {
    expect(parseEnrollStatus({ phase: 'phase1', courses: [] }).cooldownUntil).toBeNull();
    expect(parseEnrollStatus({ phase: 'phase1', courses: [], cooldownUntil: '123' }).cooldownUntil).toBeNull();
    expect(parseEnrollStatus({ phase: 'phase1', courses: [], cooldownUntil: -1 }).cooldownUntil).toBeNull();
  });
});

describe('CSV', () => {
  it('leaves plain fields alone and quotes commas, quotes and line breaks', () => {
    expect(csvField('王小明')).toBe('王小明');
    expect(csvField('資工系,學')).toBe('"資工系,學"');
    expect(csvField('他說"好"')).toBe('"他說""好"""');
    expect(csvField('一\n二')).toBe('"一\n二"');
    expect(csvField(null)).toBe('');
    expect(csvField(3)).toBe('3');
  });

  it('joins rows with CRLF under the header', () => {
    expect(toCsv(['學號', '姓名'], [['41547002S', 'A, B'], ['41547003S', '']])).toBe('學號,姓名\r\n41547002S,"A, B"\r\n41547003S,');
  });

  it('roster columns match the screen for each kind', () => {
    const ts = new Date(2026, 10, 25, 9, 5, 7).getTime();
    const row = { userId: 'u', studentId: '41547002S', name: '王, 小明', majorDept: '資工系（學）', pool: 'general' as const, ts, won: null, reason: null };
    expect(rosterColumns('fcfs').head).toEqual(['學號', '姓名', '系所', '名額類型', '搶到時間']);
    expect(rosterColumns('fcfs').cells(row)).toEqual(['41547002S', '王, 小明', '資工系（學）', '一般名額', '2026-11-25 09:05:07']);
    expect(rosterColumns('lottery').head).toEqual(['學號', '姓名', '系所', '登記時間', '抽籤結果']);
    expect(rosterColumns('lottery').cells(row)).toEqual(['41547002S', '王, 小明', '資工系（學）', '2026-11-25 09:05:07', '']);
    expect(rosterColumns('lottery').cells({ ...row, won: true })[4]).toBe('中籤');
    expect(rosterColumns('lottery').cells({ ...row, won: false })[4]).toBe('未中籤');
  });
});

describe('admin API parsing', () => {
  it('parses a student lookup with course codes', () => {
    const s = parseStudent({
      student: { id: 'u', studentId: '41547002s', email: 'e', name: 'n', majorDept: 'd' },
      lastSubmitAt: null,
      holdings: [
        { courseId: '0001', code: '0SUG538', kind: 'lottery', name: '大學入門', department: '通識' },
        { courseId: '0308', code: 'FPU0012', kind: 'seat', name: '運動生理學', department: '競技系' },
      ],
    });
    expect(s.student.studentId).toBe('41547002S');
    expect(s.holdings.map((h) => [h.code, h.kind])).toEqual([
      ['0SUG538', 'lottery'],
      ['FPU0012', 'seat'],
    ]);
  });

  it('rejects a student lookup whose holding has no code or an unknown kind', () => {
    const base = { student: { id: 'u', studentId: '41547002S', email: 'e', name: 'n', majorDept: 'd' }, lastSubmitAt: 1 };
    expect(() => parseStudent({ ...base, holdings: [{ courseId: '1', kind: 'seat', name: 'x', department: 'y' }] })).toThrow(AdminParseError);
    expect(() => parseStudent({ ...base, holdings: [{ courseId: '1', code: 'C', kind: 'other', name: 'x', department: 'y' }] })).toThrow(
      'student.holdings[0].kind',
    );
  });

  it('describes audit entries in words', () => {
    expect(describeAudit({ id: '1', admin: 'a', action: 'set_phase', detail: { semester: '115-1', from: 'phase1', to: 'lottery' }, createdAt: 1 })).toBe('115-1 第一階段 → 抽籤期間');
    expect(describeAudit({ id: '2', admin: 'a', action: 'set_cooldown', detail: { semester: '115-1', fromMinutes: 10, toMinutes: 0 }, createdAt: 1 })).toBe('115-1 10 分 → 不限');
  });
});

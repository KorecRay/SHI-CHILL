import { describe, expect, it } from 'vitest';
import { checkConflict, findConflicts } from '../../src/domain/conflict';
import { CREDIT_MAX, CREDIT_MIN, classify, computeCredits, creditLoad } from '../../src/domain/credits';
import { toGridBlocks } from '../../src/domain/blocks';
import { HISTORY_LIMIT, emptyHistory, pushHistory, redoHistory, undoHistory } from '../../src/domain/history';
import { slotBlocks } from '../../src/domain/format';
import { parsePeriodList } from '../../src/domain/periods';
import { parseTimeLocation } from '../../src/domain/timeLocation';
import type { Course, Period, Day } from '../../src/domain/types';

function course(id: string, slots: [Day, Period][], extra: Partial<Course> = {}): Course {
  return {
    id,
    code: id,
    name: id,
    dept: '資訊工程學系',
    teacher: 'T',
    credits: 3,
    type: '必修',
    timeSlots: slots.map(([day, period]) => ({ day, period, location: 'R' })),
    rating: null,
    ...extra,
  };
}

describe('checkConflict', () => {
  it('returns the course sharing a day and period', () => {
    const a = course('a', [[2, '2'], [2, '3']]);
    const b = course('b', [[2, '3'], [2, '4']]);
    expect(checkConflict(b, [a])?.id).toBe('a');
  });

  it('returns null when same period falls on a different day', () => {
    expect(checkConflict(course('b', [[3, '2']]), [course('a', [[2, '2']])])).toBeNull();
  });

  it('ignores the course itself when already scheduled', () => {
    const a = course('a', [[2, '2']]);
    expect(checkConflict(a, [a])).toBeNull();
  });

  it('findConflicts lists every overlapping course', () => {
    const a = course('a', [[1, '1']]);
    const b = course('b', [[1, '2']]);
    const c = course('c', [[1, '1'], [1, '2']]);
    expect(findConflicts(c, [a, b]).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('credits', () => {
  const major = '資訊工程學系';

  it('classifies by the documented rule order', () => {
    expect(classify(course('x', [], { type: '通識', dept: '通識教育中心' }), major)).toBe('通識');
    expect(classify(course('x', [], { type: '體育', dept: '普通體育' }), major)).toBe('體育');
    expect(classify(course('x', [], { type: '共同', dept: '共同科' }), major)).toBe('共同');
    expect(classify(course('x', [], { type: '必修', dept: major }), '體育系（學）')).toBe('外系');
    expect(classify(course('x', [], { type: '必修', dept: '體育系（學）' }), '體育系（學）')).toBe('必修');
    expect(classify(course('x', [], { dept: '電機工程學系' }), major)).toBe('外系');
    expect(classify(course('x', [], { type: '必修' }), major)).toBe('必修');
    expect(classify(course('x', [], { type: '選修' }), major)).toBe('選修');
  });

  it('counts 微積分乙（一） as 必修 for the science and engineering majors that require it', () => {
    const calcB1 = course('2787', [], { code: 'MAU0180', name: '微積分乙（一）', dept: '數學系（學）', type: '必修' });
    for (const m of ['物理系（學）', '化學系（學）', '地科系（學）', '資工系（學）', '機電系（學）', '電機系（學）', '車能學位學程（學）', '工教系（學）', '光電學位學程（學）']) {
      expect(classify(calcB1, m), m).toBe('必修');
    }
    expect(classify(calcB1, '企管系（學）')).toBe('外系');
    expect(classify(calcB1, '資工系（碩）')).toBe('外系');
    expect(classify(course('x', [], { code: 'MAU0181', dept: '數學系（學）' }), '資工系（學）')).toBe('外系');
  });

  it('re-buckets the same courses when the major changes', () => {
    const list = [course('a', [], { credits: 3 }), course('b', [], { dept: '電機工程學系', credits: 2 })];
    const cs = computeCredits(list, major);
    expect(cs.total).toBe(5);
    expect(cs.byCategory.必修).toBe(3);
    expect(cs.byCategory.外系).toBe(2);

    const ee = computeCredits(list, '電機工程學系');
    expect(ee.byCategory.必修).toBe(2);
    expect(ee.byCategory.外系).toBe(3);
  });
});

describe('toGridBlocks', () => {
  it('merges consecutive periods on one day into a single block', () => {
    const [block, ...rest] = toGridBlocks([course('a', [[2, '2'], [2, '3'], [2, '4']])]);
    expect(rest).toHaveLength(0);
    expect(block).toMatchObject({ day: 2, startIdx: 2, span: 3 });
  });

  it('splits non-adjacent periods and separate days', () => {
    const blocks = toGridBlocks([course('a', [[1, '1'], [1, '3'], [4, '1']])]);
    expect(blocks.map((b) => [b.day, b.startIdx, b.span])).toEqual([
      [1, 1, 1],
      [1, 3, 1],
      [4, 1, 1],
    ]);
  });

  it('treats the lunch-to-evening letter periods as consecutive', () => {
    const [block] = toGridBlocks([course('a', [[5, '9'], [5, '10'], [5, 'A']])]);
    expect(block?.span).toBe(3);
  });
});

describe('history', () => {
  const snap = (n: number) => ({ scheduledIds: [String(n)], holdingIds: [] });

  it('undo then redo restores the same snapshots', () => {
    let h = pushHistory(emptyHistory(), snap(1));
    const undone = undoHistory(h, snap(2));
    expect(undone?.snapshot).toEqual(snap(1));
    h = undone!.history;
    const redone = redoHistory(h, snap(1));
    expect(redone?.snapshot).toEqual(snap(2));
  });

  it('a new push clears the redo stack', () => {
    const h = undoHistory(pushHistory(emptyHistory(), snap(1)), snap(2))!.history;
    expect(pushHistory(h, snap(3)).future).toEqual([]);
  });

  it('caps past at the limit, dropping the oldest', () => {
    let h = emptyHistory();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = pushHistory(h, snap(i));
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toEqual(snap(5));
  });

  it('returns null when there is nothing to undo or redo', () => {
    expect(undoHistory(emptyHistory(), snap(1))).toBeNull();
    expect(redoHistory(emptyHistory(), snap(1))).toBeNull();
  });
});

describe('parseTimeLocation', () => {
  const brief = (text: string) => parseTimeLocation(text).map((s) => `${s.day}${s.period}@${s.location}`);

  it('expands ranges across the 10 and letter periods', () => {
    expect(brief('五 10-C 和平 綜301')).toEqual(['510@和平 綜301', '5A@和平 綜301', '5B@和平 綜301', '5C@和平 綜301']);
  });

  it('reads several comma-separated segments and single periods', () => {
    expect(brief('三 3-4 請洽系所辦, 六 A 本部')).toEqual(['33@請洽系所辦', '34@請洽系所辦', '6A@本部']);
  });

  it('yields nothing for notes and empty text', () => {
    expect(parseTimeLocation('◎密集課程')).toEqual([]);
    expect(parseTimeLocation('')).toEqual([]);
  });
});

describe('creditLoad', () => {
  it('warns below the minimum and above the maximum, inclusive bounds are normal', () => {
    const loads = [0, CREDIT_MIN - 0.5, CREDIT_MIN, CREDIT_MAX, CREDIT_MAX + 0.5].map(creditLoad);
    expect(loads).toEqual(['under', 'under', 'normal', 'normal', 'over']);
  });
});

describe('slotBlocks', () => {
  it('merges consecutive periods in the same room and splits on a gap, a room change or another day', () => {
    const c = course('x', [], {
      timeSlots: [
        { day: 3, period: '2', location: 'R1' },
        { day: 1, period: '9', location: 'R1' },
        { day: 1, period: '8', location: 'R1' },
        { day: 1, period: '10', location: 'R1' },
        { day: 1, period: 'A', location: 'R2' },
        { day: 3, period: '4', location: 'R1' },
      ],
    });
    expect(slotBlocks(c).map((b) => `${b.day}:${b.first}-${b.last}@${b.location} ${b.start}-${b.end}`)).toEqual([
      '1:8-10@R1 15:30-18:20',
      '1:A-A@R2 18:40-19:30',
      '3:2-2@R1 09:10-10:00',
      '3:4-4@R1 11:20-12:10',
    ]);
  });
});

describe('parsePeriodList', () => {
  it('dedupes and orders by period sequence', () => {
    expect(parsePeriodList('A,1, 10,1')).toEqual(['1', '10', 'A']);
  });

  it('treats an empty or missing value as no filter', () => {
    expect(parsePeriodList('')).toEqual([]);
    expect(parsePeriodList(null)).toEqual([]);
  });

  it('rejects the whole value when any period is unknown', () => {
    expect(parsePeriodList('1,Z')).toBeNull();
    expect(parsePeriodList('11')).toBeNull();
  });
});

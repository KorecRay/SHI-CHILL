import { describe, expect, it } from 'vitest';
import { isFullForMe, seatsLeft } from '../../src/domain/enroll';

describe('seatsLeft', () => {
  it('is capacity minus taken, never below zero', () => {
    expect(seatsLeft({ capacity: 50, taken: 47 })).toBe(3);
    expect(seatsLeft({ capacity: 50, taken: 50 })).toBe(0);
    expect(seatsLeft({ capacity: 50, taken: 53 })).toBe(0);
  });
});

describe('isFullForMe', () => {
  const full = { strategy: 'fcfs' as const, capacity: 50, taken: 50 };

  it('flags a full first-come course the student does not hold', () => {
    expect(isFullForMe(full, false)).toBe(true);
    expect(isFullForMe({ ...full, taken: 52 }, false)).toBe(true);
  });

  it('does not flag a course the student already holds a seat in', () => {
    expect(isFullForMe(full, true)).toBe(false);
  });

  it('does not flag open seats, lottery courses or an unknown strategy', () => {
    expect(isFullForMe({ ...full, taken: 49 }, false)).toBe(false);
    expect(isFullForMe({ ...full, strategy: 'lottery' }, false)).toBe(false);
    expect(isFullForMe({ ...full, strategy: null }, false)).toBe(false);
  });
});

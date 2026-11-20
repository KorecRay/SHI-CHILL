import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/domain/types';
import { useScheduleStore } from '../../src/stores/scheduleStore';

const doc = (majorDept: string) => ({ majorDept, scheduledCourseIds: [], holdingCourseIds: [], settings: DEFAULT_SETTINGS });

describe('major locked to the registered dept', () => {
  beforeEach(() => {
    useScheduleStore.getState().lockMajorDept(null);
    useScheduleStore.getState().setMajorDept('資工系（學）');
  });

  it('setMajorDept is ignored while signed in', () => {
    const s = useScheduleStore.getState();
    s.lockMajorDept('數學系（學）');
    const revision = useScheduleStore.getState().revision;
    useScheduleStore.getState().setMajorDept('英語系（學）');
    expect(useScheduleStore.getState().majorDept).toBe('數學系（學）');
    expect(useScheduleStore.getState().revision).toBe(revision);
  });

  it('a hydrated schedule doc does not override the lock', () => {
    useScheduleStore.getState().lockMajorDept('數學系（學）');
    useScheduleStore.getState().hydrate(doc('英語系（學）'));
    expect(useScheduleStore.getState().majorDept).toBe('數學系（學）');
  });

  it('a guest can choose again after the lock is released', () => {
    useScheduleStore.getState().lockMajorDept('數學系（學）');
    useScheduleStore.getState().lockMajorDept(null);
    useScheduleStore.getState().setMajorDept('英語系（學）');
    expect(useScheduleStore.getState().majorDept).toBe('英語系（學）');
  });

  it('an empty registered major does not lock', () => {
    useScheduleStore.getState().lockMajorDept('');
    expect(useScheduleStore.getState().lockedMajorDept).toBeNull();
  });
});

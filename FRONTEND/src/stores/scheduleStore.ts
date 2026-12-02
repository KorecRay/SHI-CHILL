import { COURSE_DATA_SEMESTER, SEMESTERS } from '../data/semesters';
import { create } from 'zustand';
import { findConflicts } from '../domain/conflict';
import {
  emptyHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type History,
  type Snapshot,
} from '../domain/history';
import { removeAll, toHolding, toScheduled } from '../domain/snapshot';
import { DEFAULT_SETTINGS, type Course, type ScheduleDoc, type ScheduleSettings } from '../domain/types';
import { useCatalogStore } from './catalogStore';

export interface PendingConflict {
  course: Course;
  conflicts: Course[];
}

interface ScheduleState {
  semester: string;
  majorDept: string;
  /** The signed-in user's registered major; while set, it wins over the schedule doc and setMajorDept. */
  lockedMajorDept: string | null;
  scheduledIds: string[];
  holdingIds: string[];
  settings: ScheduleSettings;
  history: History;
  pendingConflict: PendingConflict | null;
  /** Bumped by user-driven changes only; hydration leaves it alone so it never triggers a save. */
  revision: number;

  schedule: (id: string) => void;
  /** override = move the clashing courses to holding; both = keep them and schedule this one too (overlap); cancel = do nothing. */
  resolveConflict: (choice: 'override' | 'both' | 'cancel') => void;
  hold: (id: string) => void;
  unschedule: (id: string) => void;
  remove: (id: string) => void;
  clearHolding: () => void;
  clearSchedule: () => void;
  undo: () => void;
  redo: () => void;
  hydrate: (doc: Pick<ScheduleDoc, 'majorDept' | 'scheduledCourseIds' | 'holdingCourseIds' | 'settings'>) => void;
  setMajorDept: (dept: string) => void;
  /** Pins majorDept to the registered major on sign-in; null on sign-out lets a guest pick again. */
  lockMajorDept: (dept: string | null) => void;
  setSemester: (semester: string) => void;
  setColorMode: (mode: number) => void;
  setShowPeriodTime: (show: boolean) => void;
}

const SEMESTER_KEY = 'ntnu.semester';

function initialSemester(): string {
  try {
    const saved = localStorage.getItem(SEMESTER_KEY);
    if (saved && SEMESTERS.includes(saved)) return saved;
  } catch {
    /* storage unavailable: fall through to the default */
  }
  return COURSE_DATA_SEMESTER;
}

const DEFAULT_MAJOR = '資工系（學）';
/** The old default matched no dept in the course data; schedules saved before the fix still carry it. */
const LEGACY_MAJOR = '資訊工程學系';

const snapshotOf = (s: ScheduleState): Snapshot => ({ scheduledIds: s.scheduledIds, holdingIds: s.holdingIds });

function lookup(ids: string[]): Course[] {
  const byId = useCatalogStore.getState().courseById;
  return ids.map((id) => byId[id]).filter((c): c is Course => c !== undefined);
}

export const useScheduleStore = create<ScheduleState>()((set, get) => {
  const commit = (next: Snapshot) => {
    const s = get();
    set({
      ...next,
      history: pushHistory(s.history, snapshotOf(s)),
      revision: s.revision + 1,
    });
  };

  const travel = (result: { history: History; snapshot: Snapshot } | null) => {
    if (!result) return;
    set({ ...result.snapshot, history: result.history, revision: get().revision + 1 });
  };

  return {
    semester: initialSemester(),
    majorDept: DEFAULT_MAJOR,
    lockedMajorDept: null,
    scheduledIds: [],
    holdingIds: [],
    settings: DEFAULT_SETTINGS,
    history: emptyHistory(),
    pendingConflict: null,
    revision: 0,

    schedule: (id) => {
      const s = get();
      if (s.scheduledIds.includes(id)) return;
      const course = useCatalogStore.getState().courseById[id];
      if (!course) return;
      const conflicts = findConflicts(course, lookup(s.scheduledIds));
      if (conflicts.length > 0) {
        set({ pendingConflict: { course, conflicts } });
        return;
      }
      commit(toScheduled(snapshotOf(s), id));
    },

    resolveConflict: (choice) => {
      const pending = get().pendingConflict;
      if (!pending) return;
      set({ pendingConflict: null });
      if (choice === 'cancel') return;
      // Overlap is allowed: lottery courses are backups, and enrolment settles clashes by priority.
      if (choice === 'both') {
        commit(toScheduled(snapshotOf(get()), pending.course.id));
        return;
      }
      let next = snapshotOf(get());
      for (const c of pending.conflicts) next = toHolding(next, c.id);
      commit(toScheduled(next, pending.course.id));
    },

    hold: (id) => {
      const s = get();
      if (s.holdingIds.includes(id) && !s.scheduledIds.includes(id)) return;
      commit(toHolding(snapshotOf(s), id));
    },

    unschedule: (id) => {
      const s = get();
      if (!s.scheduledIds.includes(id)) return;
      commit(toHolding(snapshotOf(s), id));
    },

    remove: (id) => {
      const s = get();
      if (!s.scheduledIds.includes(id) && !s.holdingIds.includes(id)) return;
      commit(removeAll(snapshotOf(s), id));
    },

    clearHolding: () => {
      const s = get();
      if (s.holdingIds.length === 0) return;
      commit({ scheduledIds: s.scheduledIds, holdingIds: [] });
    },

    clearSchedule: () => {
      const s = get();
      if (s.scheduledIds.length === 0) return;
      commit({ scheduledIds: [], holdingIds: s.holdingIds });
    },

    undo: () => travel(undoHistory(get().history, snapshotOf(get()))),
    redo: () => travel(redoHistory(get().history, snapshotOf(get()))),

    hydrate: (doc) =>
      set({
        majorDept: get().lockedMajorDept ?? (doc.majorDept === LEGACY_MAJOR ? DEFAULT_MAJOR : doc.majorDept || get().majorDept),
        scheduledIds: doc.scheduledCourseIds,
        holdingIds: doc.holdingCourseIds.filter((id) => !doc.scheduledCourseIds.includes(id)),
        settings: doc.settings,
        history: emptyHistory(),
        pendingConflict: null,
      }),

    setMajorDept: (dept) => {
      if (get().lockedMajorDept !== null || dept === get().majorDept) return;
      set({ majorDept: dept, revision: get().revision + 1 });
    },

    lockMajorDept: (dept) => {
      const locked = dept || null;
      if (locked === get().lockedMajorDept && (locked === null || locked === get().majorDept)) return;
      // No revision bump: this mirrors the account, it is not a user edit to save.
      set(locked ? { lockedMajorDept: locked, majorDept: locked } : { lockedMajorDept: null });
    },

    setSemester: (semester) => {
      if (semester === get().semester) return;
      try {
        localStorage.setItem(SEMESTER_KEY, semester);
      } catch {
        /* storage unavailable: semester just won't be remembered */
      }
      set({ semester, scheduledIds: [], holdingIds: [], history: emptyHistory(), pendingConflict: null });
    },

    setColorMode: (colorMode) => set({ settings: { ...get().settings, colorMode }, revision: get().revision + 1 }),
    setShowPeriodTime: (showPeriodTime) =>
      set({ settings: { ...get().settings, showPeriodTime }, revision: get().revision + 1 }),
  };
});

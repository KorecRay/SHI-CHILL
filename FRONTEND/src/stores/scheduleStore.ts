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
  scheduledIds: string[];
  holdingIds: string[];
  settings: ScheduleSettings;
  history: History;
  pendingConflict: PendingConflict | null;
  /** Bumped by user-driven changes only; hydration leaves it alone so it never triggers a save. */
  revision: number;

  schedule: (id: string) => void;
  resolveConflict: (choice: 'override' | 'cancel') => void;
  hold: (id: string) => void;
  unschedule: (id: string) => void;
  remove: (id: string) => void;
  clearHolding: () => void;
  clearSchedule: () => void;
  undo: () => void;
  redo: () => void;
  hydrate: (doc: Pick<ScheduleDoc, 'majorDept' | 'scheduledCourseIds' | 'holdingCourseIds' | 'settings'>) => void;
  applyImport: (doc: Pick<ScheduleDoc, 'majorDept' | 'scheduledCourseIds' | 'holdingCourseIds' | 'settings'>) => void;
  setMajorDept: (dept: string) => void;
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
    majorDept: '資訊工程學系',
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
        majorDept: doc.majorDept || get().majorDept,
        scheduledIds: doc.scheduledCourseIds,
        holdingIds: doc.holdingCourseIds.filter((id) => !doc.scheduledCourseIds.includes(id)),
        settings: doc.settings,
        history: emptyHistory(),
        pendingConflict: null,
      }),

    applyImport: (doc) => {
      const s = get();
      set({
        scheduledIds: doc.scheduledCourseIds,
        holdingIds: doc.holdingCourseIds,
        majorDept: doc.majorDept || s.majorDept,
        settings: doc.settings,
        history: pushHistory(s.history, snapshotOf(s)),
        revision: s.revision + 1,
      });
    },

    setMajorDept: (dept) => {
      if (dept === get().majorDept) return;
      set({ majorDept: dept, revision: get().revision + 1 });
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

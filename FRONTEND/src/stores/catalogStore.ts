import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getCoursesByIds, listDepts, searchCourses } from '../api/courses';
import { COURSE_DATA_SEMESTER } from '../data/semesters';
import type { Course, Day, Period } from '../domain/types';

export interface CatalogFilters {
  q: string;
  dept: string;
  day: Day | null;
  periods: Period[];
  type: string;
  semester: string;
}

const PAGE_SIZE = 50;
const CACHE_LIMIT = 1000;

interface CatalogState {
  filters: CatalogFilters;
  resultIds: string[];
  total: number;
  page: number;
  loading: boolean;
  error: string | null;
  depts: string[];
  courseById: Record<string, Course>;
  setFilters: (patch: Partial<CatalogFilters>) => void;
  search: () => Promise<void>;
  loadMore: () => Promise<void>;
  loadDepts: () => Promise<void>;
  upsert: (courses: Course[]) => void;
  ensureCourses: (semester: string, ids: string[]) => Promise<void>;
}

let searchSeq = 0;

function apiQuery(f: CatalogFilters, page: number) {
  return {
    semester: f.semester,
    q: f.q.trim() || undefined,
    dept: f.dept || undefined,
    day: f.day ?? undefined,
    period: f.periods.join(',') || undefined,
    type: f.type || undefined,
    page,
    pageSize: PAGE_SIZE,
  };
}

function merge(cache: Record<string, Course>, courses: Course[]): Record<string, Course> {
  const next = { ...cache };
  for (const c of courses) next[c.id] = c;
  return next;
}

export const useCatalogStore = create<CatalogState>()(
  persist(
    (set, get) => ({
      filters: { q: '', dept: '', day: null, periods: [], type: '', semester: COURSE_DATA_SEMESTER },
      resultIds: [],
      total: 0,
      page: 0,
      loading: false,
      error: null,
      depts: [],
      courseById: {},

      setFilters: (patch) => {
        set({ filters: { ...get().filters, ...patch } });
        void get().search();
      },

      search: async () => {
        const seq = ++searchSeq;
        set({ loading: true, error: null });
        try {
          const res = await searchCourses(apiQuery(get().filters, 1));
          if (seq !== searchSeq) return;
          set({
            resultIds: res.items.map((c) => c.id),
            total: res.total,
            page: 1,
            loading: false,
            courseById: merge(get().courseById, res.items),
          });
        } catch (e) {
          if (seq !== searchSeq) return;
          set({ loading: false, error: e instanceof Error ? e.message : '搜尋失敗' });
        }
      },

      loadMore: async () => {
        const { loading, resultIds, total, page, filters } = get();
        if (loading || page === 0 || resultIds.length >= total) return;
        const seq = ++searchSeq;
        set({ loading: true });
        try {
          const res = await searchCourses(apiQuery(filters, page + 1));
          if (seq !== searchSeq) return;
          const seen = new Set(get().resultIds);
          set({
            resultIds: [...get().resultIds, ...res.items.map((c) => c.id).filter((id) => !seen.has(id))],
            total: res.total,
            page: page + 1,
            loading: false,
            courseById: merge(get().courseById, res.items),
          });
        } catch (e) {
          if (seq !== searchSeq) return;
          set({ loading: false, error: e instanceof Error ? e.message : '載入失敗' });
        }
      },

      loadDepts: async () => {
        try {
          set({ depts: await listDepts(get().filters.semester) });
        } catch {
          set({ depts: [] });
        }
      },

      upsert: (courses) => set({ courseById: merge(get().courseById, courses) }),

      ensureCourses: async (semester, ids) => {
        const cache = get().courseById;
        const missing = ids.filter((id) => !cache[id]);
        if (missing.length === 0) return;
        try {
          get().upsert(await getCoursesByIds(semester, missing));
        } catch (e) {
          set({ error: `無法載入課表中的課程：${e instanceof Error ? e.message : '未知錯誤'}` });
        }
      },
    }),
    {
      name: 'ntnu.catalog.courses',
      // Bump whenever courses.sql is re-imported, so cached rows (e.g. garbled teacher names) are refetched.
      version: 1,
      migrate: () => ({ courseById: {} }),
      partialize: (s) => ({ courseById: Object.fromEntries(Object.entries(s.courseById).slice(-CACHE_LIMIT)) }),
    },
  ),
);

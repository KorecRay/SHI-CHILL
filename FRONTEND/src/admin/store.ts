import { create } from 'zustand';
import { ApiError } from '../api/client';
import { COURSE_DATA_SEMESTER } from '../data/semesters';
import { adminApi, type Admin } from './api';

export const ADMIN_PAGES = ['overview', 'phase', 'fcfs', 'lottery', 'student', 'settings', 'audit'] as const;
export type AdminPage = (typeof ADMIN_PAGES)[number];

export const PAGE_LABEL: Record<AdminPage, string> = {
  overview: '總覽',
  phase: '選課階段',
  fcfs: '先搶名單',
  lottery: '抽籤池',
  student: '學生查詢',
  settings: '設定',
  audit: '操作紀錄',
};

interface AdminState {
  /** undefined while the first /me check runs. */
  admin: Admin | null | undefined;
  semester: string;
  page: AdminPage;
  check: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setPage: (p: AdminPage) => void;
  /** Call from any page's catch: a 401 means the admin session ended, so drop back to the login screen. */
  handleError: (e: unknown) => string;
}

const pageFromHash = (): AdminPage =>
  (typeof window !== 'undefined' && ADMIN_PAGES.find((p) => `#${p}` === window.location.hash)) || 'overview';

export const useAdminStore = create<AdminState>()((set, get) => ({
  admin: undefined,
  semester: COURSE_DATA_SEMESTER,
  page: pageFromHash(),

  check: async () => {
    try {
      set({ admin: await adminApi.me() });
    } catch {
      set({ admin: null });
    }
  },

  login: async (username, password) => {
    const admin = await adminApi.login(username, password);
    if (!admin) throw new Error('登入失敗');
    set({ admin });
  },

  logout: async () => {
    try {
      await adminApi.logout();
    } finally {
      set({ admin: null });
    }
  },

  setPage: (page) => {
    window.location.hash = page;
    set({ page });
  },

  handleError: (e) => {
    if (e instanceof ApiError && e.status === 401 && get().admin) set({ admin: null });
    return e instanceof Error ? e.message : '發生錯誤，請再試一次。';
  },
}));

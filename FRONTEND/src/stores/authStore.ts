import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as authApi from '../api/auth';
import { ApiError } from '../api/client';
import type { User } from '../domain/types';

interface AuthState {
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    register: (input: { email: string; password: string; name: string; majorDept: string }) => Promise<void>;
    logout: () => Promise<void>;
    clearSession: () => void;
    loadMe: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            login: async (email, password) => set({ user: await authApi.login({ email, password }) }),
            register: async (input) => set({ user: await authApi.register(input) }),
            logout: async () => {
                await authApi.logout().catch(() => { });
                set({ user: null });
            },
            clearSession: () => set({ user: null }),
            loadMe: async () => {
                try {
                    set({ user: await authApi.me() });
                } catch (e) {
                    if (e instanceof ApiError && e.status === 401) set({ user: null });
                }
            },
        }),
        { name: 'ntnu.auth', partialize: (s) => ({ user: s.user }) },
    ),
);

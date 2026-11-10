import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as authApi from '../api/auth';
import { ApiError } from '../api/client';
import type { User } from '../domain/types';

interface AuthState {
    token: string | null;
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    register: (input: { email: string; password: string; name: string; majorDept: string }) => Promise<void>;
    logout: () => void;
    loadMe: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set, get) => ({
            token: null,
            user: null,
            login: async (email, password) => {
                const { token, user } = await authApi.login({ email, password });
                set({ token, user });
            },
            register: async (input) => {
                const { token, user } = await authApi.register(input);
                set({ token, user });
            },
            logout: () => set({ token: null, user: null }),
            loadMe: async () => {
                if (!get().token) return;
                try {
                    set({ user: await authApi.me() });
                } catch (e) {
                    if (e instanceof ApiError && e.status === 401) set({ token: null, user: null });
                }
            },
        }),
        { name: 'ntnu.auth', partialize: (s) => ({ token: s.token, user: s.user }) },
    ),
);

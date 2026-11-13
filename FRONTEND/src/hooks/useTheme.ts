import { create } from 'zustand';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'ntnu.theme';
const NEXT: Record<ThemeChoice, ThemeChoice> = { system: 'light', light: 'dark', dark: 'system' };

function read(): ThemeChoice {
    try {
        const v = localStorage.getItem(KEY);
        return v === 'light' || v === 'dark' ? v : 'system';
    } catch {
        return 'system';
    }
}

function applyTheme(choice: ThemeChoice) {
    const dark = choice === 'dark' || (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
}

export const useTheme = create<{ choice: ThemeChoice; cycle: () => void }>((set, get) => ({
    choice: read(),
    cycle: () => {
        const choice = NEXT[get().choice];
        try {
            localStorage.setItem(KEY, choice);
        } catch {
            /* theme still applies for this session */
        }
        applyTheme(choice);
        set({ choice });
    },
}));

export function initTheme() {
    applyTheme(useTheme.getState().choice);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (useTheme.getState().choice === 'system') applyTheme('system');
    });
}

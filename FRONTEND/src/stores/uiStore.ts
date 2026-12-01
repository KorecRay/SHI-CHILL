import { create } from 'zustand';
import type { CreditCategory } from '../domain/types';

export type ModalState =
    | { kind: 'detail'; courseId: string }
    | { kind: 'auth' }
    | { kind: 'export' }
    | { kind: 'info' }
    | { kind: 'saveCooldown' };

export type Drawer = 'left' | 'right' | null;

export const CENTER_VIEWS = ['plan', 'enroll', 'credits', 'results'] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

interface UiState {
    modal: ModalState | null;
    drawer: Drawer;
    categoryFilter: CreditCategory | null;
    editMode: boolean;
    centerView: CenterView;
    openModal: (m: ModalState) => void;
    closeModal: () => void;
    setDrawer: (d: Drawer) => void;
    setCategoryFilter: (c: CreditCategory | null) => void;
    setEditMode: (v: boolean) => void;
    setCenterView: (v: CenterView) => void;
}

export const useUiStore = create<UiState>()((set) => ({
    modal: null,
    drawer: null,
    categoryFilter: null,
    editMode: true,
    centerView: 'plan',
    openModal: (modal) => set({ modal }),
    closeModal: () => set({ modal: null }),
    setDrawer: (drawer) => set({ drawer }),
    setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
    setEditMode: (editMode) => set({ editMode }),
    setCenterView: (centerView) => set({ centerView }),
}));

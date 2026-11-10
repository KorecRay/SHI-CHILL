import { create } from 'zustand';
import type { CreditCategory } from '../domain/types';

export type ModalState =
  | { kind: 'detail'; courseId: string }
  | { kind: 'auth' }
  | { kind: 'export' }
  | { kind: 'info' };

export type Drawer = 'left' | 'right' | null;

interface UiState {
  modal: ModalState | null;
  drawer: Drawer;
  categoryFilter: CreditCategory | null;
  editMode: boolean;
  openModal: (m: ModalState) => void;
  closeModal: () => void;
  setDrawer: (d: Drawer) => void;
  setCategoryFilter: (c: CreditCategory | null) => void;
  setEditMode: (v: boolean) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  modal: null,
  drawer: null,
  categoryFilter: null,
  editMode: true,
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setDrawer: (drawer) => set({ drawer }),
  setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
  setEditMode: (editMode) => set({ editMode }),
}));

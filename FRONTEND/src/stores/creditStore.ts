import type { CommonSlot } from '../domain/commonCredits';
import { create } from 'zustand';
import { getCredits, getCurriculum, putCredits } from '../api/curriculum';
import { EMPTY_RECORD, type Bucket, type CreditRecord, type CurriculumMap } from '../domain/creditMap';

const SAVE_DEBOUNCE_MS = 800;

export type MapEntry = { status: 'loading' } | { status: 'ready'; map: CurriculumMap | null } | { status: 'error'; message: string };
export type RecordStatus = 'idle' | 'loading' | 'ready' | 'saving' | 'error';

interface CreditState {
  /** Per department name; a ready entry with map null means the department has no map. Maps are static, so each loads once. */
  maps: Record<string, MapEntry>;
  /** User id the record belongs to; null for guests, whose record stays empty. */
  owner: string | null;
  record: CreditRecord;
  version: number;
  recordStatus: RecordStatus;
  recordError: string | null;
  loadMap: (dept: string) => Promise<void>;
  /** Loads the signed-in user's record, or clears it for a guest. Re-running for the same owner is a no-op. */
  setOwner: (userId: string | null) => Promise<void>;
  toggleTaken: (code: string) => void;
  addCustom: (input: { name: string; credits: number; bucket: Bucket; slot?: CommonSlot }) => void;
  removeCustom: (id: string) => void;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : '發生錯誤');

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let ownerSeq = 0;
let inflight: Promise<void> | null = null;

export const useCreditStore = create<CreditState>()((set, get) => {
  const save = async () => {
    saveTimer = null;
    const seq = ownerSeq;
    // One PUT at a time, so the next one carries the version the previous one returned.
    const previous = inflight;
    let done = () => {};
    inflight = new Promise<void>((r) => (done = r));
    try {
      await previous;
      if (seq === ownerSeq) await put(seq);
    } finally {
      done();
    }
  };

  const put = async (seq: number) => {
    const { record, version } = get();
    set({ recordStatus: 'saving' });
    try {
      const res = await putCredits(record, version);
      if (seq !== ownerSeq) return;
      if (res.ok) {
        // A newer edit may have queued another save meanwhile; keep the local record either way.
        set({ version: res.version, recordStatus: saveTimer ? 'saving' : 'ready', recordError: null });
      } else {
        // Someone else saved first: take the server's copy, as the schedule sync does.
        set({ record: { takenCodes: res.current.takenCodes, custom: res.current.custom }, version: res.current.version, recordStatus: 'ready', recordError: null });
      }
    } catch (e) {
      if (seq === ownerSeq) set({ recordStatus: 'error', recordError: errorText(e) });
    }
  };

  const edit = (next: CreditRecord) => {
    if (!get().owner) return;
    set({ record: next, recordStatus: 'saving' });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void save(), SAVE_DEBOUNCE_MS);
  };

  return {
    maps: {},
    owner: null,
    record: EMPTY_RECORD,
    version: 0,
    recordStatus: 'idle',
    recordError: null,

    loadMap: async (dept) => {
      const entry = get().maps[dept];
      if (!dept || entry?.status === 'ready' || entry?.status === 'loading') return;
      set({ maps: { ...get().maps, [dept]: { status: 'loading' } } });
      try {
        const map = await getCurriculum(dept);
        set({ maps: { ...get().maps, [dept]: { status: 'ready', map } } });
      } catch (e) {
        set({ maps: { ...get().maps, [dept]: { status: 'error', message: errorText(e) } } });
      }
    },

    setOwner: async (userId) => {
      if (userId === get().owner && get().recordStatus !== 'error') return;
      const seq = ++ownerSeq;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      set({ owner: userId, record: EMPTY_RECORD, version: 0, recordError: null, recordStatus: userId ? 'loading' : 'idle' });
      if (!userId) return;
      try {
        const stored = await getCredits();
        if (seq !== ownerSeq) return;
        set({ record: { takenCodes: stored.takenCodes, custom: stored.custom }, version: stored.version, recordStatus: 'ready' });
      } catch (e) {
        if (seq === ownerSeq) set({ recordStatus: 'error', recordError: errorText(e) });
      }
    },

    toggleTaken: (code) => {
      const { record } = get();
      const has = record.takenCodes.includes(code);
      edit({ ...record, takenCodes: has ? record.takenCodes.filter((c) => c !== code) : [...record.takenCodes, code] });
    },

    addCustom: ({ name, credits, bucket, slot }) => {
      const { record } = get();
      const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const entry = { id, name: name.trim(), credits, bucket, ...(bucket === 'common' && slot ? { slot } : {}) };
      edit({ ...record, custom: [...record.custom, entry] });
    },

    removeCustom: (id) => {
      const { record } = get();
      edit({ ...record, custom: record.custom.filter((c) => c.id !== id) });
    },
  };
});

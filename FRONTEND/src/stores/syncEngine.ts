import { create } from 'zustand';
import { getSchedule, putSchedule, type ScheduleInput } from '../api/schedule';
import { parseScheduleDoc } from '../api/parse';
import { DEFAULT_SETTINGS, type ScheduleDoc } from '../domain/types';
import { useAuthStore } from './authStore';
import { useCatalogStore } from './catalogStore';
import { useScheduleStore } from './scheduleStore';

export type SyncStatus = 'local' | 'saved' | 'pending' | 'saving' | 'error';

export const useSyncStatus = create<{ status: SyncStatus }>(() => ({ status: 'local' }));
const setStatus = (status: SyncStatus) => useSyncStatus.setState({ status });

const DEBOUNCE_MS = 1500;
const guestKey = (semester: string) => `ntnu.guest.schedule.${semester}`;

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: ScheduleInput | null = null;
let loadSeq = 0;
let started = false;

function currentInput(): ScheduleInput {
  const s = useScheduleStore.getState();
  return {
    semester: s.semester,
    majorDept: s.majorDept,
    scheduledCourseIds: s.scheduledIds,
    holdingCourseIds: s.holdingIds,
    settings: s.settings,
  };
}

function readGuest(semester: string): ScheduleDoc | null {
  try {
    const raw = localStorage.getItem(guestKey(semester));
    return raw ? parseScheduleDoc(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeGuest(input: ScheduleInput) {
  try {
    localStorage.setItem(guestKey(input.semester), JSON.stringify(input));
  } catch {
    /* quota or privacy mode: guest data is best-effort */
  }
}

const isEmpty = (d: Pick<ScheduleDoc, 'scheduledCourseIds' | 'holdingCourseIds'>) =>
  d.scheduledCourseIds.length === 0 && d.holdingCourseIds.length === 0;

function apply(doc: ScheduleDoc) {
  useScheduleStore.getState().hydrate(doc);
  void useCatalogStore.getState().ensureCourses([...doc.scheduledCourseIds, ...doc.holdingCourseIds]);
}

function clearTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

export async function flushNow(): Promise<void> {
  clearTimer();
  const doc = pending;
  if (!doc) return;
  pending = null;
  setStatus('saving');
  try {
    await putSchedule(doc);
    if (!timer && !pending) setStatus('saved');
  } catch {
    pending ??= doc;
    setStatus('error');
  }
}

function onLocalChange() {
  const input = currentInput();
  if (!useAuthStore.getState().token) {
    writeGuest(input);
    setStatus('local');
    return;
  }
  pending = input;
  setStatus('pending');
  clearTimer();
  timer = setTimeout(() => void flushNow(), DEBOUNCE_MS);
}

async function load() {
  const seq = ++loadSeq;
  const { semester } = useScheduleStore.getState();
  const { token, user } = useAuthStore.getState();

  if (!token) {
    apply(readGuest(semester) ?? emptyDoc(semester, useScheduleStore.getState().majorDept));
    setStatus('local');
    return;
  }

  try {
    const remote = await getSchedule(semester);
    if (seq !== loadSeq) return;
    const doc = { ...remote, majorDept: remote.majorDept || user?.majorDept || '' };
    const guest = readGuest(semester);
    if (isEmpty(doc) && guest && !isEmpty(guest)) {
      apply({ ...guest, majorDept: doc.majorDept || guest.majorDept });
      onLocalChange();
      return;
    }
    apply(doc);
    setStatus('saved');
  } catch {
    if (seq === loadSeq) setStatus('error');
  }
}

function emptyDoc(semester: string, majorDept: string): ScheduleDoc {
  return { semester, majorDept, scheduledCourseIds: [], holdingCourseIds: [], settings: DEFAULT_SETTINGS, updatedAt: 0 };
}

export function retrySync() {
  if (pending) void flushNow();
  else void load();
}

export function startSyncEngine() {
  if (started) return;
  started = true;

  useScheduleStore.subscribe((s, prev) => {
    if (s.semester !== prev.semester) {
      void flushNow();
      void load();
    } else if (s.revision !== prev.revision) {
      onLocalChange();
    }
  });

  useAuthStore.subscribe((s, prev) => {
    if (s.token === prev.token) return;
    clearTimer();
    pending = null;
    void load();
  });

  void load();
}

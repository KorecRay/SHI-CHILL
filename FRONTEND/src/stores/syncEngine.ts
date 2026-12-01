import { create } from 'zustand';
import { getSchedule, putSchedule, type ScheduleInput } from '../api/schedule';
import { parseScheduleDoc } from '../api/parse';
import { DEFAULT_SETTINGS, type ScheduleDoc } from '../domain/types';
import { useAuthStore } from './authStore';
import { useCatalogStore } from './catalogStore';
import { useScheduleStore } from './scheduleStore';

export type SyncStatus = 'local' | 'saved' | 'pending' | 'saving' | 'error';

export const useSyncStatus = create<{ status: SyncStatus; notice: string | null }>(() => ({ status: 'local', notice: null }));
const setStatus = (status: SyncStatus) => useSyncStatus.setState({ status });
export const dismissSyncNotice = () => useSyncStatus.setState({ notice: null });

const OVERRIDDEN_NOTICE = '課表已在其他裝置更新，已載入最新版本，這個分頁尚未儲存的修改已捨棄。';

/** Saves are manual to keep D1 traffic down; the client allows one per window (the server does not enforce it). */
export const SAVE_COOLDOWN_MS = 10_000;
const guestKey = (semester: string) => `ntnu.guest.schedule.${semester}`;

let lastSaveAt = 0;
let pending: ScheduleInput | null = null;
let inFlight: Promise<void> | null = null;
const versions = new Map<string, number>();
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
  void useCatalogStore.getState().ensureCourses(doc.semester, [...doc.scheduledCourseIds, ...doc.holdingCourseIds]);
}

export const hasUnsavedChanges = () => pending !== null;

/** The save button: refuses inside the cooldown so repeated clicks cannot spam PUTs. */
export async function saveNow(): Promise<'saved' | 'cooldown' | 'idle'> {
  if (!pending) return 'idle';
  if (Date.now() - lastSaveAt < SAVE_COOLDOWN_MS) return 'cooldown';
  lastSaveAt = Date.now();
  await flushNow();
  return 'saved';
}

export async function flushNow(): Promise<void> {
  // One PUT at a time: each carries the version the previous one returned.
  while (inFlight) await inFlight;
  const doc = pending;
  if (!doc) return;
  pending = null;
  setStatus('saving');
  inFlight = send(doc).finally(() => {
    inFlight = null;
  });
  await inFlight;
}

async function send(doc: ScheduleInput) {
  try {
    const result = await putSchedule(doc, versions.get(doc.semester) ?? 0);
    if (result.ok) {
      versions.set(doc.semester, result.version);
    } else {
      // Another device saved first; its version wins and local unsaved edits for that semester are dropped.
      versions.set(doc.semester, result.current.version);
      if (pending?.semester === doc.semester) pending = null;
      if (useScheduleStore.getState().semester === doc.semester) apply(result.current);
      useSyncStatus.setState({ notice: OVERRIDDEN_NOTICE });
    }
    setStatus(pending ? 'pending' : 'saved');
  } catch {
    pending ??= doc;
    setStatus('error');
  }
}

function onLocalChange() {
  const input = currentInput();
  if (!useAuthStore.getState().user) {
    writeGuest(input);
    setStatus('local');
    return;
  }
  pending = input;
  setStatus('pending');
}

async function load() {
  const seq = ++loadSeq;
  const { semester } = useScheduleStore.getState();
  const { user } = useAuthStore.getState();

  if (!user) {
    apply(readGuest(semester) ?? emptyDoc(semester, useScheduleStore.getState().majorDept));
    setStatus('local');
    return;
  }

  try {
    const remote = await getSchedule(semester);
    if (seq !== loadSeq) return;
    versions.set(semester, remote.version);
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
  return { semester, majorDept, scheduledCourseIds: [], holdingCourseIds: [], settings: DEFAULT_SETTINGS, version: 0, updatedAt: 0 };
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

  // The registered major always wins while signed in, including when /me refreshes the same user.
  const lockMajor = () => useScheduleStore.getState().lockMajorDept(useAuthStore.getState().user?.majorDept ?? null);
  lockMajor();

  useAuthStore.subscribe((s, prev) => {
    if (s.user?.majorDept !== prev.user?.majorDept || s.user?.id !== prev.user?.id) lockMajor();
    if (s.user?.id === prev.user?.id) return;
    pending = null;
    versions.clear();
    dismissSyncNotice();
    void load();
  });

  // Edits are no longer saved on their own, so leaving with some pending gets the browser's confirm prompt.
  window.addEventListener('beforeunload', (e) => {
    if (!pending) return;
    e.preventDefault();
    e.returnValue = '';
  });

  void load();
}

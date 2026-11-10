import { parseCourse } from '../../api/parse';
import { isRecord } from '../../api/client';
import { DEFAULT_SETTINGS, type Course, type ScheduleSettings } from '../../domain/types';
import { useCatalogStore } from '../../stores/catalogStore';
import { useScheduleStore } from '../../stores/scheduleStore';
import { downloadBlob } from './download';

interface Backup {
  semester: string;
  majorDept: string;
  scheduledCourseIds: string[];
  holdingCourseIds: string[];
  settings: ScheduleSettings;
  courses: Course[];
}

export function exportBackup() {
  const s = useScheduleStore.getState();
  const byId = useCatalogStore.getState().courseById;
  const courses = [...s.scheduledIds, ...s.holdingIds].map((id) => byId[id]).filter((c): c is Course => !!c);
  const backup: Backup = {
    semester: s.semester,
    majorDept: s.majorDept,
    scheduledCourseIds: s.scheduledIds,
    holdingCourseIds: s.holdingIds,
    settings: s.settings,
    courses,
  };
  downloadBlob(
    new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    `ntnu-schedule-${s.semester}.json`,
  );
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function parseBackup(v: unknown): Backup {
  if (!isRecord(v) || typeof v.semester !== 'string' || !Array.isArray(v.scheduledCourseIds)) {
    throw new Error('不是有效的課表備份檔');
  }
  const st = isRecord(v.settings) ? v.settings : {};
  return {
    semester: v.semester,
    majorDept: typeof v.majorDept === 'string' ? v.majorDept : '',
    scheduledCourseIds: strings(v.scheduledCourseIds),
    holdingCourseIds: strings(v.holdingCourseIds),
    settings: {
      colorMode: typeof st.colorMode === 'number' ? st.colorMode : DEFAULT_SETTINGS.colorMode,
      showPeriodTime: typeof st.showPeriodTime === 'boolean' ? st.showPeriodTime : DEFAULT_SETTINGS.showPeriodTime,
    },
    courses: Array.isArray(v.courses) ? v.courses.map(parseCourse).filter((c): c is Course => c !== null) : [],
  };
}

export async function importBackup(file: File): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('檔案不是有效的 JSON');
  }
  const backup = parseBackup(parsed);
  const current = useScheduleStore.getState().semester;
  if (backup.semester !== current) {
    throw new Error(`備份檔屬於 ${backup.semester} 學期，請先切換到該學期再匯入`);
  }
  useCatalogStore.getState().upsert(backup.courses);
  useScheduleStore.getState().applyImport(backup);
}

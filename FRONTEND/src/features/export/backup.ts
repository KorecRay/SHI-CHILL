import type { Course, ScheduleSettings } from '../../domain/types';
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

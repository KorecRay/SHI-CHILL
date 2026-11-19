import { resolveLocation } from './campusGis';
import { PERIOD_IDS, type Day, type Period, type TimeSlot } from './types';

const DAY_BY_CHAR: Record<string, Day> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const SEGMENT = /^(\S)\s+([0-9A-D]+)(?:-([0-9A-D]+))?\s*(.*)$/;

/**
 * Parses the NTNU `time_location` column, e.g. "二 2-4 社114, 五 10-C 和平 綜301".
 * Segments that are notes rather than times ("◎密集課程") yield no slots.
 */
export function parseTimeLocation(text: string): TimeSlot[] {
    const slots: TimeSlot[] = [];
    for (const segment of text.split(/,\s*/)) {
        const m = SEGMENT.exec(segment.trim());
        if (!m) continue;
        const day = DAY_BY_CHAR[m[1]!];
        const from = PERIOD_IDS.indexOf(m[2] as Period);
        const to = m[3] === undefined ? from : PERIOD_IDS.indexOf(m[3] as Period);
        if (day === undefined || from < 0 || to < from) continue;
        const location = m[4]!.trim();
        const gis = resolveLocation(location);
        for (let i = from; i <= to; i++) {
            slots.push({
                day,
                period: PERIOD_IDS[i]!,
                location,
                buildingName: gis.buildingName ?? undefined,
                floor: gis.floor ?? undefined,
                floorText: gis.floorText ?? undefined,
                campus: gis.campus,
            });
        }
    }
    return slots;
}

import { RATING_AXES, RATING_MAX, RATING_MIN } from '../domain/ratings';
import { PERIOD_IDS, type Course, type CourseRating, type Day, type Period, type ScheduleDoc, type TimeSlot, type User } from '../domain/types';
import { isRecord } from './client';

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function parseSlot(v: unknown): TimeSlot | null {
    if (!isRecord(v)) return null;
    const day = Number(v.day);
    const period = String(v.period);
    if (!Number.isInteger(day) || day < 1 || day > 6) return null;
    if (!(PERIOD_IDS as readonly string[]).includes(period)) return null;
    return { day: day as Day, period: period as Period, location: str(v.location) };
}

const isScore = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= RATING_MIN && v <= RATING_MAX;

export function parseRating(v: unknown): CourseRating | null {
    if (!isRecord(v)) return null;
    const out: Partial<CourseRating> = {};
    for (const { key } of RATING_AXES) {
        const score = v[key];
        if (!isScore(score)) return null;
        out[key] = score;
    }
    return out as CourseRating;
}

export function parseCourse(v: unknown): Course | null {
    if (!isRecord(v) || typeof v.id !== 'string') return null;
    const slots = Array.isArray(v.timeSlots) ? v.timeSlots : [];
    return {
        id: v.id,
        code: str(v.code),
        name: str(v.name),
        dept: str(v.dept),
        teacher: str(v.teacher),
        credits: Number(v.credits) || 0,
        type: str(v.type),
        timeSlots: slots.map(parseSlot).filter((s): s is TimeSlot => s !== null),
        rating: parseRating(v.rating),
        raw: isRecord(v.raw) ? v.raw : undefined,
    };
}

export function parseUser(v: unknown): User {
    const r = isRecord(v) ? v : {};
    return { id: str(r.id), email: str(r.email), name: str(r.name), majorDept: str(r.majorDept), studentId: str(r.studentId).toUpperCase() };
}

export function parseScheduleDoc(v: unknown): ScheduleDoc {
    const r = isRecord(v) ? v : {};
    const s = isRecord(r.settings) ? r.settings : {};
    return {
        semester: str(r.semester),
        majorDept: str(r.majorDept),
        scheduledCourseIds: strArray(r.scheduledCourseIds),
        holdingCourseIds: strArray(r.holdingCourseIds),
        settings: {
            colorMode: typeof s.colorMode === 'number' ? s.colorMode : 0,
            showPeriodTime: typeof s.showPeriodTime === 'boolean' ? s.showPeriodTime : true,
        },
        version: Number(r.version) || 0,
        updatedAt: Number(r.updatedAt) || 0,
    };
}

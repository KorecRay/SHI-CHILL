export type Day = 1 | 2 | 3 | 4 | 5 | 6;

export const PERIOD_IDS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'A', 'B', 'C', 'D'] as const;
export type Period = (typeof PERIOD_IDS)[number];

export interface TimeSlot {
    day: Day;
    period: Period;
    location: string;
    buildingName?: string;
    floor?: number;
    floorText?: string;
    campus?: string;
}

export interface CourseRating {
    difficulty: number;
    homework: number;
    examProject: number;
    gain: number;
}

export interface Course {
    id: string;
    code: string;
    name: string;
    dept: string;
    teacher: string;
    credits: number;
    type: string;
    timeSlots: TimeSlot[];
    rating: CourseRating | null;
    raw?: Record<string, unknown>;
}

export interface User {
    id: string;
    email: string;
    name: string;
    majorDept: string;
    /** Empty for accounts the server has not backfilled yet. */
    studentId: string;
}

export interface ScheduleSettings {
    colorMode: number;
    showPeriodTime: boolean;
}

export interface ScheduleDoc {
    semester: string;
    majorDept: string;
    scheduledCourseIds: string[];
    holdingCourseIds: string[];
    settings: ScheduleSettings;
    version: number;
    updatedAt: number;
}

export const CREDIT_CATEGORIES = ['必修', '選修', '通識', '共同', '體育', '外系'] as const;
export type CreditCategory = (typeof CREDIT_CATEGORIES)[number];

export const DEFAULT_SETTINGS: ScheduleSettings = { colorMode: 0, showPeriodTime: true };

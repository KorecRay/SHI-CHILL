import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import type { Semester } from './semesters';

export interface ScheduleSettings {
    colorMode: number;
    showPeriodTime: boolean;
}

export interface ScheduleInput {
    semester: Semester;
    majorDept: string;
    scheduledCourseIds: string[];
    holdingCourseIds: string[];
    settings: ScheduleSettings;
}

export interface ScheduleDoc extends ScheduleInput {
    version: number;
    updatedAt: number;
}

export type PutResult = { ok: true; version: number; updatedAt: number } | { ok: false; current: ScheduleDoc | null };

export const CREDIT_BUCKETS = ['common', 'deptRequired', 'deptElective', 'free'] as const;
export type CreditBucket = (typeof CREDIT_BUCKETS)[number];

/** Matches the frontend's commonCredits slots: which common-required part a hand-entered common course fills. */
export const COMMON_SLOTS = [
    'chinese',
    'english',
    'pe',
    'ge:humanities',
    'ge:social',
    'ge:natural',
    'ge:logic',
    'ge:cross',
    'ge:selfStudy',
    'ge:other',
] as const;
export type CommonSlot = (typeof COMMON_SLOTS)[number];

export interface CreditRecord {
    /** Curriculum-map course codes ticked as already taken. */
    takenCodes: string[];
    /** Courses taken that are not on the map, entered by hand. */
    custom: { id: string; name: string; credits: number; bucket: CreditBucket; slot?: CommonSlot }[];
}

export interface CreditDoc extends CreditRecord {
    version: number;
}

export type PutCreditsResult = { ok: true; version: number } | { ok: false; current: CreditDoc };

type Row = {
    semester: string;
    major_dept: string;
    scheduled_ids: string;
    holding_ids: string;
    settings: string;
    version: number;
    updated_at: number;
};

/** One instance per user. Owns that user's schedules; nothing else ever writes them. */
export class UserDO extends DurableObject<Env> {
    private sql: SqlStorage;

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.sql.exec(`CREATE TABLE IF NOT EXISTS schedules (
      semester      TEXT PRIMARY KEY,
      major_dept    TEXT NOT NULL,
      scheduled_ids TEXT NOT NULL,
      holding_ids   TEXT NOT NULL,
      settings      TEXT NOT NULL,
      version       INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    )`);
        // At most one row (id = 1): the whole record is small and always read and written together.
        this.sql.exec(`CREATE TABLE IF NOT EXISTS credit_record (
      id      INTEGER PRIMARY KEY CHECK (id = 1),
      data    TEXT NOT NULL,
      version INTEGER NOT NULL
    )`);
        // The frontend's old default major matched no dept in the course data; schedules saved before the fix carry it.
        this.sql.exec(`UPDATE schedules SET major_dept = '資工系（學）' WHERE major_dept = '資訊工程學系'`);
    }

    getSchedule(semester: Semester): ScheduleDoc | null {
        const row = this.sql.exec<Row>('SELECT * FROM schedules WHERE semester = ?', semester).toArray()[0];
        if (!row) return null;
        return {
            semester,
            majorDept: row.major_dept,
            scheduledCourseIds: JSON.parse(row.scheduled_ids),
            holdingCourseIds: JSON.parse(row.holding_ids),
            settings: JSON.parse(row.settings),
            version: row.version,
            updatedAt: row.updated_at,
        };
    }

    /** Optimistic concurrency: the write lands only if the caller saw the latest version. */
    putSchedule(input: ScheduleInput, baseVersion: number): PutResult {
        const current = this.getSchedule(input.semester);
        if ((current?.version ?? 0) !== baseVersion) return { ok: false, current };

        const version = baseVersion + 1;
        const updatedAt = Date.now();
        this.sql.exec(
            `INSERT OR REPLACE INTO schedules (semester, major_dept, scheduled_ids, holding_ids, settings, version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
            input.semester,
            input.majorDept,
            JSON.stringify(input.scheduledCourseIds),
            JSON.stringify(input.holdingCourseIds),
            JSON.stringify(input.settings),
            version,
            updatedAt,
        );
        return { ok: true, version, updatedAt };
    }

    getCredits(): CreditDoc {
        const row = this.sql.exec<{ data: string; version: number }>('SELECT data, version FROM credit_record WHERE id = 1').toArray()[0];
        if (!row) return { takenCodes: [], custom: [], version: 0 };
        const { takenCodes, custom } = JSON.parse(row.data) as CreditRecord;
        return { takenCodes, custom, version: row.version };
    }

    /** Same optimistic concurrency as putSchedule. */
    putCredits(record: CreditRecord, baseVersion: number): PutCreditsResult {
        const current = this.getCredits();
        if (current.version !== baseVersion) return { ok: false, current };
        const version = baseVersion + 1;
        this.sql.exec(
            'INSERT OR REPLACE INTO credit_record (id, data, version) VALUES (1, ?, ?)',
            JSON.stringify({ takenCodes: record.takenCodes, custom: record.custom }),
            version,
        );
        return { ok: true, version };
    }
}

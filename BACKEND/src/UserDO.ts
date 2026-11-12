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
}

import type { ScheduleDoc } from '../domain/types';
import { ApiError, isRecord, request } from './client';
import { parseScheduleDoc } from './parse';

export async function getSchedule(semester: string): Promise<ScheduleDoc> {
    return parseScheduleDoc(await request('GET', '/api/schedule', { query: { semester } }));
}

export type ScheduleInput = Omit<ScheduleDoc, 'updatedAt' | 'version'>;

export type PutResult = { ok: true; version: number } | { ok: false; current: ScheduleDoc };

/** Resolves `ok: false` with the server's newer doc when `baseVersion` is stale (HTTP 409). */
export async function putSchedule(input: ScheduleInput, baseVersion: number): Promise<PutResult> {
    try {
        const data = await request('PUT', '/api/schedule', { body: { ...input, baseVersion } });
        return { ok: true, version: isRecord(data) ? Number(data.version) || 0 : 0 };
    } catch (e) {
        if (e instanceof ApiError && e.status === 409 && isRecord(e.data)) {
            return { ok: false, current: parseScheduleDoc(e.data.current) };
        }
        throw e;
    }
}

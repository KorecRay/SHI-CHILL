import type { ScheduleDoc } from '../domain/types';
import { request } from './client';
import { parseScheduleDoc } from './parse';

export async function getSchedule(semester: string): Promise<ScheduleDoc> {
    return parseScheduleDoc(await request('GET', '/api/schedule', { query: { semester } }));
}

export type ScheduleInput = Omit<ScheduleDoc, 'updatedAt'>;

export async function putSchedule(input: ScheduleInput): Promise<void> {
    await request('PUT', '/api/schedule', { body: input });
}

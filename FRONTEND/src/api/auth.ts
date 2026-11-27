import type { User } from '../domain/types';
import { isRecord, request } from './client';
import { parseUser } from './parse';

const parseAuth = (data: unknown): User => parseUser(isRecord(data) ? data.user : null);

/**
 * Degree (4 bachelor, 6 master, 8 doctor) + 2-digit entry year + 2-digit dept + 3-digit serial + a letter, e.g. 41547002S.
 * Inferred from examples, not an official spec; the server checks the same pattern.
 */
const STUDENT_ID = /^[468]\d{7}[A-Z]$/i;
export const normalizeStudentId = (v: string) => v.trim().toUpperCase();
export const isStudentId = (v: string) => STUDENT_ID.test(v.trim());

export interface RegisterInput {
    email: string;
    password: string;
    name: string;
    majorDept: string;
    studentId: string;
}

export async function register(input: RegisterInput) {
    return parseAuth(await request('POST', '/api/auth/register', { body: { ...input, studentId: normalizeStudentId(input.studentId) } }));
}

export async function login(input: { email: string; password: string }) {
    return parseAuth(await request('POST', '/api/auth/login', { body: input }));
}

export async function me(): Promise<User> {
    return parseAuth(await request('GET', '/api/auth/me'));
}

export async function logout(): Promise<void> {
    await request('POST', '/api/auth/logout');
}

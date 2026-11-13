import type { User } from '../domain/types';
import { isRecord, request } from './client';
import { parseUser } from './parse';

const parseAuth = (data: unknown): User => parseUser(isRecord(data) ? data.user : null);

export async function register(input: { email: string; password: string; name: string; majorDept: string }) {
    return parseAuth(await request('POST', '/api/auth/register', { body: input }));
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

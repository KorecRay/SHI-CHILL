import type { User } from '../domain/types';
import { isRecord, request } from './client';
import { parseUser } from './parse';

export interface AuthResult {
  token: string;
  user: User;
}

function parseAuth(data: unknown): AuthResult {
  if (!isRecord(data) || typeof data.token !== 'string') throw new Error('伺服器回應格式錯誤');
  return { token: data.token, user: parseUser(data.user) };
}

export async function register(input: { email: string; password: string; name: string; majorDept: string }) {
  return parseAuth(await request('POST', '/api/auth/register', { body: input }));
}

export async function login(input: { email: string; password: string }) {
  return parseAuth(await request('POST', '/api/auth/login', { body: input }));
}

export async function me(): Promise<User> {
  const data = await request('GET', '/api/auth/me');
  return parseUser(isRecord(data) ? data.user : null);
}

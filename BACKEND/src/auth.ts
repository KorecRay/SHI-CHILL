import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { sign, verify } from 'hono/jwt';
import type { AppEnv } from './env';

// Workers cap PBKDF2 at 100k iterations; the count is stored per user so it can be raised later.
const PBKDF2_ITERATIONS = 100_000;
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const MIN_PASSWORD_LENGTH = 8;

const hex = (buf: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

async function hashPassword(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return hex(bits);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  major_dept: string;
  password_hash: string;
  password_salt: string;
  password_iter: number;
}

const publicUser = (u: Pick<UserRow, 'id' | 'email' | 'name' | 'major_dept'>) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  majorDept: u.major_dept,
});

const issueToken = (userId: string, secret: string) =>
  sign({ sub: userId, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS }, secret, 'HS256');

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return c.json({ error: '尚未登入' }, 401);
  try {
    const payload = await verify(token, c.env.JWT_SECRET, 'HS256');
    if (typeof payload.sub !== 'string') throw new Error('bad sub');
    c.set('userId', payload.sub);
  } catch {
    return c.json({ error: '登入已失效，請重新登入' }, 401);
  }
  await next();
});

export const authRoutes = new Hono<AppEnv>()
  .post('/register', async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
    const email = str(body.email).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const name = str(body.name);
    const majorDept = str(body.majorDept);
    if (!email.includes('@') || !name || !majorDept) return c.json({ error: '請填寫完整欄位' }, 400);
    if (password.length < MIN_PASSWORD_LENGTH) return c.json({ error: `密碼至少 ${MIN_PASSWORD_LENGTH} 個字元` }, 400);

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const user = { id: `u_${crypto.randomUUID()}`, email, name, major_dept: majorDept };
    try {
      await c.env.USERS_DB.prepare(
        `INSERT INTO users (id, email, password_hash, password_salt, password_iter, name, major_dept, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(user.id, email, await hashPassword(password, salt, PBKDF2_ITERATIONS), hex(salt), PBKDF2_ITERATIONS, name, majorDept, Date.now())
        .run();
    } catch (e) {
      if (String(e).includes('UNIQUE')) return c.json({ error: '此 Email 已被註冊' }, 409);
      throw e;
    }
    return c.json({ token: await issueToken(user.id, c.env.JWT_SECRET), user: publicUser(user) }, 201);
  })
  .post('/login', async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
    const email = str(body.email).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const row = await c.env.USERS_DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
    const ok = row && timingSafeEqual(await hashPassword(password, unhex(row.password_salt), row.password_iter), row.password_hash);
    if (!ok) return c.json({ error: '帳號或密碼錯誤' }, 401);
    return c.json({ token: await issueToken(row.id, c.env.JWT_SECRET), user: publicUser(row) });
  })
  .get('/me', requireUser, async (c) => {
    const row = await c.env.USERS_DB.prepare('SELECT id, email, name, major_dept FROM users WHERE id = ?')
      .bind(c.get('userId'))
      .first<UserRow>();
    if (!row) return c.json({ error: '帳號不存在' }, 401);
    return c.json({ user: publicUser(row) });
  });

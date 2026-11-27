import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from './env';

export const PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;

export const hex = (buf: ArrayBuffer | Uint8Array) =>
    [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => Number.parseInt(h, 16));

export async function hashPassword(password: string, salt: Uint8Array, iterations: number): Promise<string> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
    return hex(bits);
}

export function timingSafeEqual(a: string, b: string): boolean {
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
    student_id: string | null;
    password_hash: string;
    password_salt: string;
    password_iter: number;
}

const publicUser = (u: Pick<UserRow, 'id' | 'email' | 'name' | 'major_dept' | 'student_id'>) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    majorDept: u.major_dept,
    studentId: u.student_id,
});

// Inferred from the sample 41547002S (no official spec): level 4/6/8, entry year 2, dept 2, serial 3, then a letter.
const STUDENT_ID = /^[468]\d{7}[A-Z]$/;
export const parseStudentId = (v: unknown): string | null => {
    const id = typeof v === 'string' ? v.trim().toUpperCase() : '';
    return STUDENT_ID.test(id) ? id : null;
};

// Only the hash is stored, so a leaked sessions table cannot be replayed as session cookies.
export const hashToken = async (token: string) =>
    hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));

const SESSION_COOKIE = 'session';
export const COOKIE_OPTS = { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', prefix: 'host' } as const;

const sessionToken = (c: Context<AppEnv>) => getCookie(c, SESSION_COOKIE, 'host') || null;

async function startSession(c: Context<AppEnv>, userId: string): Promise<void> {
    const db = c.env.USERS_DB;
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const now = Date.now();
    await db.batch([
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').bind(userId, now),
        db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
            .bind(await hashToken(token), userId, now, now + SESSION_TTL_MS),
    ]);
    setCookie(c, SESSION_COOKIE, token, { ...COOKIE_OPTS, maxAge: SESSION_TTL_MS / 1000 });
}

export const rateLimited = createMiddleware<AppEnv>(async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') ?? 'local';
    const { success } = await c.env.AUTH_RATE_LIMITER.limit({ key: `${c.req.path}:${ip}` });
    if (!success) return c.json({ error: '嘗試次數過多，請稍後再試' }, 429);
    await next();
});

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
    const token = sessionToken(c);
    if (!token) return c.json({ error: '尚未登入' }, 401);
    const session = await c.env.USERS_DB.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
        .bind(await hashToken(token), Date.now())
        .first<{ user_id: string }>();
    if (!session) return c.json({ error: '登入已失效，請重新登入' }, 401);
    c.set('userId', session.user_id);
    await next();
});

export const authRoutes = new Hono<AppEnv>()
    .post('/register', rateLimited, async (c) => {
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const email = str(body.email).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const name = str(body.name);
        const majorDept = str(body.majorDept);
        if (!email.includes('@') || !name || !majorDept || !str(body.studentId)) return c.json({ error: '請填寫完整欄位' }, 400);
        const studentId = parseStudentId(body.studentId);
        if (!studentId) return c.json({ error: '學號格式錯誤，例如 41547002S' }, 400);
        if (password.length < MIN_PASSWORD_LENGTH) return c.json({ error: `密碼至少 ${MIN_PASSWORD_LENGTH} 個字元` }, 400);

        const salt = crypto.getRandomValues(new Uint8Array(16));
        const user = { id: `u_${crypto.randomUUID()}`, email, name, major_dept: majorDept, student_id: studentId };
        try {
            await c.env.USERS_DB.prepare(
                `INSERT INTO users (id, email, password_hash, password_salt, password_iter, name, major_dept, student_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
                .bind(user.id, email, await hashPassword(password, salt, PBKDF2_ITERATIONS), hex(salt), PBKDF2_ITERATIONS, name, majorDept, studentId, Date.now())
                .run();
        } catch (e) {
            const msg = String(e);
            if (msg.includes('UNIQUE') && msg.includes('student_id')) return c.json({ error: '學號已被使用' }, 409);
            if (msg.includes('UNIQUE')) return c.json({ error: '此 Email 已被註冊' }, 409);
            throw e;
        }
        await startSession(c, user.id);
        return c.json({ user: publicUser(user) }, 201);
    })
    .post('/login', rateLimited, async (c) => {
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const email = str(body.email).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const row = await c.env.USERS_DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
        const ok = row && timingSafeEqual(await hashPassword(password, unhex(row.password_salt), row.password_iter), row.password_hash);
        if (!ok) return c.json({ error: '帳號或密碼錯誤' }, 401);
        await startSession(c, row.id);
        return c.json({ user: publicUser(row) });
    })
    .post('/logout', async (c) => {
        const token = sessionToken(c);
        if (token) await c.env.USERS_DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
        deleteCookie(c, SESSION_COOKIE, COOKIE_OPTS);
        return c.json({ success: true });
    })
    .get('/me', requireUser, async (c) => {
        const row = await c.env.USERS_DB.prepare('SELECT id, email, name, major_dept, student_id FROM users WHERE id = ?')
            .bind(c.get('userId'))
            .first<UserRow>();
        if (!row) return c.json({ error: '帳號不存在' }, 401);
        return c.json({ user: publicUser(row) });
    });

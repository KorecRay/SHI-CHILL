import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { COOKIE_OPTS, hashPassword, hashToken, hex, rateLimited, timingSafeEqual, unhex } from '../auth';
import type { AppEnv } from '../env';

const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
/** Kept apart from the student cookie ('session'), so a student session never reaches admin routes. */
const ADMIN_COOKIE = 'admin_session';
/** Recorded as the admin in the audit log when a request authenticates with ADMIN_TOKEN. */
export const TOKEN_ADMIN = 'token';

interface AdminRow {
    id: string;
    username: string;
    password_hash: string;
    password_salt: string;
    password_iter: number;
}

const adminToken = (c: Context<AppEnv>) => getCookie(c, ADMIN_COOKIE, 'host') || null;

// Hashing both sides first makes the comparison constant-time regardless of the tokens' lengths.
async function bearerMatches(given: string, expected: string): Promise<boolean> {
    const [a, b] = await Promise.all([hashToken(given), hashToken(expected)]);
    return timingSafeEqual(a, b);
}

/** An admin cookie session, or `Authorization: Bearer <ADMIN_TOKEN>` for scripts. Student sessions are never accepted. */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
    const bearer = c.req.header('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (bearer) {
        const expected = c.env.ADMIN_TOKEN;
        if (!expected || !(await bearerMatches(bearer, expected))) return c.json({ error: '管理權杖錯誤' }, 401);
        c.set('adminId', TOKEN_ADMIN);
        return next();
    }
    const token = adminToken(c);
    if (!token) return c.json({ error: '尚未登入管理後台' }, 401);
    const session = await c.env.USERS_DB.prepare('SELECT admin_id FROM admin_sessions WHERE token_hash = ? AND expires_at > ?')
        .bind(await hashToken(token), Date.now())
        .first<{ admin_id: string }>();
    if (!session) return c.json({ error: '管理後台登入已失效，請重新登入' }, 401);
    c.set('adminId', session.admin_id);
    await next();
});

export const adminAuthRoutes = new Hono<AppEnv>()
    .post('/login', rateLimited, async (c) => {
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const row = await c.env.USERS_DB.prepare('SELECT * FROM admins WHERE username = ?').bind(username).first<AdminRow>();
        const ok = row && timingSafeEqual(await hashPassword(password, unhex(row.password_salt), row.password_iter), row.password_hash);
        if (!ok) return c.json({ error: '帳號或密碼錯誤' }, 401);

        const db = c.env.USERS_DB;
        const token = hex(crypto.getRandomValues(new Uint8Array(32)));
        const now = Date.now();
        await db.batch([
            db.prepare('DELETE FROM admin_sessions WHERE admin_id = ? AND expires_at <= ?').bind(row.id, now),
            db.prepare('INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
                .bind(await hashToken(token), row.id, now, now + ADMIN_SESSION_TTL_MS),
        ]);
        setCookie(c, ADMIN_COOKIE, token, { ...COOKIE_OPTS, maxAge: ADMIN_SESSION_TTL_MS / 1000 });
        return c.json({ admin: { id: row.id, username: row.username } });
    })
    .post('/logout', async (c) => {
        const token = adminToken(c);
        if (token) await c.env.USERS_DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
        deleteCookie(c, ADMIN_COOKIE, COOKIE_OPTS);
        return c.json({ success: true });
    })
    .get('/me', requireAdmin, async (c) => {
        const adminId = c.get('adminId');
        if (adminId === TOKEN_ADMIN) return c.json({ admin: { id: TOKEN_ADMIN, username: TOKEN_ADMIN } });
        const row = await c.env.USERS_DB.prepare('SELECT id, username FROM admins WHERE id = ?').bind(adminId).first<{ id: string; username: string }>();
        if (!row) return c.json({ error: '管理員不存在' }, 401);
        return c.json({ admin: row });
    });

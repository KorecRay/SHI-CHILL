import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { authRoutes } from './auth';
import type { AppEnv } from './env';
import { courseRoutes } from './routes/courses';
import { creditRoutes } from './routes/credits';
import { curriculumRoutes } from './routes/curriculum';
import { enrollRoutes } from './routes/enroll';
import { scheduleRoutes } from './routes/schedule';

export { EnrollmentDO } from './EnrollmentDO';
export { UserDO } from './UserDO';

const app = new Hono<AppEnv>();

app.use('/api/*', secureHeaders(), csrf(), async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
});

app.route('/api/auth', authRoutes);
app.route('/api/courses', courseRoutes);
app.route('/api/schedule', scheduleRoutes);
app.route('/api/curriculum', curriculumRoutes);
app.route('/api/credits', creditRoutes);
app.route('/api', enrollRoutes);

/**
 * Hashed build files. The SPA fallback answers a missing path with index.html, so a tab opened before a deploy
 * would import HTML as a module (and /assets/* is cached for a year). A stale name must be a plain 404 instead.
 */
app.get('/assets/*', async (c) => {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    if (res.headers.get('content-type')?.startsWith('text/html')) {
        return c.text('Not found', 404, { 'Cache-Control': 'no-store' });
    }
    return res;
});

app.notFound((c) => c.json({ error: '找不到路由' }, 404));
app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: '伺服器錯誤' }, 500);
});

export default app;

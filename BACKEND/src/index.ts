import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authRoutes } from './auth';
import type { AppEnv } from './env';
import { courseRoutes } from './routes/courses';
import { scheduleRoutes } from './routes/schedule';

export { UserDO } from './UserDO';

const app = new Hono<AppEnv>();

app.use('/api/*', (c, next) =>
    cors({
        origin: c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()),
        allowMethods: ['GET', 'POST', 'PUT', 'OPTIONS'],
        allowHeaders: ['Authorization', 'Content-Type'],
        maxAge: 86400,
    })(c, next),
);

app.route('/api/auth', authRoutes);
app.route('/api/courses', courseRoutes);
app.route('/api/schedule', scheduleRoutes);

app.notFound((c) => c.json({ error: '找不到路由' }, 404));
app.onError((err, c) => {
    console.error(err);
    return c.json({ error: '伺服器錯誤' }, 500);
});

export default app;

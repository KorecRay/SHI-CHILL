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

app.notFound((c) => c.json({ error: '找不到路由' }, 404));
app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: '伺服器錯誤' }, 500);
});

export default app;

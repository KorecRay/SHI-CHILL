import { Hono } from 'hono';
import { requireUser } from '../auth';
import type { AppEnv } from '../env';
import { parseSemester } from '../semesters';
import type { ScheduleInput } from '../UserDO';

const MAX_IDS = 300;
const DEFAULT_SETTINGS = { colorMode: 0, showPeriodTime: true };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const idList = (v: unknown): string[] | null =>
    Array.isArray(v) && v.length <= MAX_IDS && v.every((x) => typeof x === 'string' && x.length <= 32) ? [...new Set(v)] : null;

function parseInput(b: Record<string, unknown>): ScheduleInput | null {
    const semester = parseSemester(b.semester);
    const scheduledCourseIds = idList(b.scheduledCourseIds);
    const holdingCourseIds = idList(b.holdingCourseIds);
    const s = isRecord(b.settings) ? b.settings : {};
    if (!semester || !scheduledCourseIds || !holdingCourseIds || typeof b.majorDept !== 'string') return null;
    return {
        semester,
        majorDept: b.majorDept.slice(0, 64),
        scheduledCourseIds,
        holdingCourseIds,
        settings: {
            colorMode: typeof s.colorMode === 'number' ? s.colorMode : DEFAULT_SETTINGS.colorMode,
            showPeriodTime: typeof s.showPeriodTime === 'boolean' ? s.showPeriodTime : DEFAULT_SETTINGS.showPeriodTime,
        },
    };
}

export const scheduleRoutes = new Hono<AppEnv>()
    .use(requireUser)
    .get('/', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const doc = await c.env.USER_DO.getByName(c.get('userId')).getSchedule(semester);
        return c.json(
            doc ?? {
                semester,
                majorDept: '',
                scheduledCourseIds: [],
                holdingCourseIds: [],
                settings: DEFAULT_SETTINGS,
                version: 0,
                updatedAt: 0,
            },
        );
    })
    .put('/', async (c) => {
        const body = await c.req.json<unknown>().catch(() => null);
        const input = isRecord(body) ? parseInput(body) : null;
        const baseVersion = isRecord(body) ? body.baseVersion : undefined;
        if (!input || typeof baseVersion !== 'number' || !Number.isInteger(baseVersion)) {
            return c.json({ error: '課表格式錯誤' }, 400);
        }
        const result = await c.env.USER_DO.getByName(c.get('userId')).putSchedule(input, baseVersion);
        if (!result.ok) return c.json({ error: '課表已在其他裝置更新', current: result.current }, 409);
        return c.json({ success: true, version: result.version, updatedAt: result.updatedAt });
    });

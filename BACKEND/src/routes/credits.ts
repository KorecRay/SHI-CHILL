import { Hono } from 'hono';
import { requireUser } from '../auth';
import type { AppEnv } from '../env';
import { COMMON_SLOTS, CREDIT_BUCKETS, type CommonSlot, type CreditBucket, type CreditRecord } from '../UserDO';

const MAX_TAKEN = 300;
const MAX_CUSTOM = 100;
const MAX_CODE_LENGTH = 20;
const MAX_TEXT_LENGTH = 64;
const MAX_CREDITS = 20;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isBucket = (v: unknown): v is CreditBucket => CREDIT_BUCKETS.some((b) => b === v);
const isSlot = (v: unknown): v is CommonSlot => COMMON_SLOTS.some((s) => s === v);

function parseRecord(b: Record<string, unknown>): CreditRecord | null {
    const { takenCodes, custom } = b;
    if (!Array.isArray(takenCodes) || takenCodes.length > MAX_TAKEN) return null;
    if (!takenCodes.every((code) => isText(code, MAX_CODE_LENGTH))) return null;
    if (!Array.isArray(custom) || custom.length > MAX_CUSTOM) return null;

    const items: CreditRecord['custom'] = [];
    for (const item of custom) {
        if (!isRecord(item)) return null;
        const { id, name, credits, bucket, slot } = item;
        if (!isText(id, MAX_TEXT_LENGTH) || !isText(name, MAX_TEXT_LENGTH) || !isBucket(bucket)) return null;
        if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || credits > MAX_CREDITS) return null;
        if (slot !== undefined && (bucket !== 'common' || !isSlot(slot))) return null;
        items.push({ id, name, credits, bucket, ...(slot === undefined ? {} : { slot }) });
    }
    return { takenCodes: [...new Set(takenCodes as string[])], custom: items };
}

export const creditRoutes = new Hono<AppEnv>()
    .use(requireUser)
    .get('/', async (c) => c.json(await c.env.USER_DO.getByName(c.get('userId')).getCredits()))
    .put('/', async (c) => {
        const body = await c.req.json<unknown>().catch(() => null);
        const record = isRecord(body) ? parseRecord(body) : null;
        const baseVersion = isRecord(body) ? body.baseVersion : undefined;
        if (!record || typeof baseVersion !== 'number' || !Number.isInteger(baseVersion)) {
            return c.json({ error: '學分紀錄格式錯誤' }, 400);
        }
        const result = await c.env.USER_DO.getByName(c.get('userId')).putCredits(record, baseVersion);
        if (!result.ok) return c.json({ error: '學分紀錄已在其他裝置更新', current: result.current }, 409);
        return c.json({ version: result.version });
    });

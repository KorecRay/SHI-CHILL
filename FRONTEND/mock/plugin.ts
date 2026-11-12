import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { handleCourses } from './courses';

interface MockUser {
  id: string;
  email: string;
  password: string;
  name: string;
  majorDept: string;
}

interface MockSchedule {
  majorDept: string;
  scheduledCourseIds: string[];
  holdingCourseIds: string[];
  settings: { colorMode: number; showPeriodTime: boolean };
  version: number;
  updatedAt: number;
}

const LATENCY_MS = 150;
const SAVE_LATENCY_MS = 450;

const users = new Map<string, MockUser>();
const tokens = new Map<string, string>();
const schedules = new Map<string, MockSchedule>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  const v: unknown = JSON.parse(text);
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const publicUser = ({ id, email, name, majorDept }: MockUser) => ({ id, email, name, majorDept });

const COOKIE = '__Host-session';

function startSession(res: ServerResponse, userId: string) {
  const token = `mock.${userId}.${Math.random().toString(36).slice(2)}`;
  tokens.set(token, userId);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; Max-Age=86400; HttpOnly; Secure; SameSite=Strict`);
}

function sessionToken(req: IncomingMessage): string {
  const pair = (req.headers.cookie ?? '').split(/;\s*/).find((p) => p.startsWith(`${COOKIE}=`));
  return pair?.slice(COOKIE.length + 1) ?? '';
}

function authUser(req: IncomingMessage): MockUser | null {
  const id = tokens.get(sessionToken(req));
  return (id && users.get(id)) || null;
}

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '');
  const method = req.method ?? 'GET';
  await sleep(LATENCY_MS);

  if (method === 'GET' && handleCourses(path, url, res, send)) return;

  if (method === 'POST' && path === '/auth/register') {
    const b = await readJson(req);
    const email = str(b.email).trim().toLowerCase();
    if (!email || !str(b.password) || !str(b.name)) return send(res, 400, { error: '請填寫完整欄位' });
    if ([...users.values()].some((u) => u.email === email)) return send(res, 409, { error: '此 Email 已被註冊' });
    const user: MockUser = {
      id: `u_${users.size + 1}`,
      email,
      password: str(b.password),
      name: str(b.name),
      majorDept: str(b.majorDept) || '資工系（學）',
    };
    users.set(user.id, user);
    startSession(res, user.id);
    return send(res, 201, { user: publicUser(user) });
  }

  if (method === 'POST' && path === '/auth/login') {
    const b = await readJson(req);
    const email = str(b.email).trim().toLowerCase();
    const user = [...users.values()].find((u) => u.email === email && u.password === str(b.password));
    if (!user) return send(res, 401, { error: '帳號或密碼錯誤' });
    startSession(res, user.id);
    return send(res, 200, { user: publicUser(user) });
  }

  if (method === 'POST' && path === '/auth/logout') {
    tokens.delete(sessionToken(req));
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
    return send(res, 200, { success: true });
  }

  const user = authUser(req);
  if (!user) return send(res, 401, { error: '尚未登入' });

  if (method === 'GET' && path === '/auth/me') return send(res, 200, { user: publicUser(user) });

  if (method === 'GET' && path === '/schedule') {
    const semester = url.searchParams.get('semester') ?? '';
    const saved = schedules.get(`${user.id}|${semester}`);
    return send(res, 200, {
      semester,
      ...(saved ?? {
        majorDept: user.majorDept,
        scheduledCourseIds: [],
        holdingCourseIds: [],
        settings: { colorMode: 0, showPeriodTime: true },
        version: 0,
        updatedAt: 0,
      }),
    });
  }

  if (method === 'PUT' && path === '/schedule') {
    const b = await readJson(req);
    const semester = str(b.semester);
    if (!semester) return send(res, 400, { error: '缺少 semester' });
    await sleep(SAVE_LATENCY_MS);
    const key = `${user.id}|${semester}`;
    const current = schedules.get(key);
    if ((current?.version ?? 0) !== b.baseVersion) {
      return send(res, 409, { error: '課表已在其他裝置更新', current: current && { semester, ...current } });
    }
    const version = (current?.version ?? 0) + 1;
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const s = (typeof b.settings === 'object' && b.settings !== null ? b.settings : {}) as Record<string, unknown>;
    const updatedAt = Date.now();
    schedules.set(key, {
      majorDept: str(b.majorDept) || user.majorDept,
      scheduledCourseIds: ids(b.scheduledCourseIds),
      holdingCourseIds: ids(b.holdingCourseIds),
      settings: {
        colorMode: typeof s.colorMode === 'number' ? s.colorMode : 0,
        showPeriodTime: typeof s.showPeriodTime === 'boolean' ? s.showPeriodTime : true,
      },
      version,
      updatedAt,
    });
    return send(res, 200, { success: true, version, updatedAt });
  }

  send(res, 404, { error: '找不到路由' });
}

export function mockApi(): Plugin {
  return {
    name: 'ntnu-mock-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res) => {
        route(req, res).catch(() => send(res, 500, { error: 'mock 伺服器錯誤' }));
      });
    },
  };
}

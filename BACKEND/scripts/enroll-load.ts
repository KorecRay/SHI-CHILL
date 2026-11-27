import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const USERS = Number(process.env.LOAD_USERS ?? 300);
const PORT = Number(process.env.LOAD_PORT ?? 8788);
const BASE = `http://localhost:${PORT}`;
const SEM = '115-1';
const PREFIX = 'loadtest-';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? randomBytes(24).toString('hex');

const backendDir = fileURLToPath(new URL('..', import.meta.url));
const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
// Isolated state: a fresh copy of both D1s and an empty EnrollmentDO every run, so reruns give the same numbers.
const PERSIST = at('.wrangler/loadtest-state');
const COURSES_SQL = at('.generated/courses_115_1.sql');
const USERS_SQL = at('.generated/loadtest-users.sql');

// Run wrangler's JS entry with node directly: no shell, so SQL with spaces and quotes reaches it as one argument.
const WRANGLER = at('node_modules/wrangler/bin/wrangler.js');
const wrangler = (...args: string[]) =>
  execFileSync(process.execPath, [WRANGLER, ...args, '--local', `--persist-to=${PERSIST}`], {
    cwd: backendDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const query = <T>(db: string, sql: string): T[] =>
  JSON.parse(wrangler('d1', 'execute', db, '--json', `--command=${sql.replace(/\s+/g, ' ')}`))[0].results;

interface PickedCourse {
  serial_no: string;
  department: string;
  category: string;
  limit_count: number;
  pre_enrolled: number;
}

function setUp(): { users: { id: string; token: string; majorDept: string }[]; courses: Record<string, PickedCourse> } {
  if (!existsSync(COURSES_SQL)) throw new Error(`missing ${COURSES_SQL}; run npm run import-courses -- 115-1 <courses.sql> <course_ratings.sql> --local first`);
  rmSync(PERSIST, { recursive: true, force: true });
  wrangler('d1', 'migrations', 'apply', 'shichill-users');
  wrangler('d1', 'execute', 'shichill-courses', `--file=${COURSES_SQL}`, '--yes');

  const pick = (where: string, order = 'serial_no') =>
    query<PickedCourse>('shichill-courses', `SELECT serial_no, department, category, limit_count, pre_enrolled FROM course_view_115_1 WHERE ${where} ORDER BY ${order} LIMIT 1`)[0];
  const courses = {
    // Needs seats left after pre-enrolment, or the oversell check has nothing to check.
    // Most seats left, so half the winners dropping still frees a meaningful number of seats.
    hot: pick(`category = '必修' AND limit_count <= 60 AND pre_enrolled < limit_count`, 'limit_count - pre_enrolled DESC, serial_no'),
    elective: pick(`category = '選修' AND pre_enrolled < limit_count`, 'limit_count DESC, serial_no'),
    genEd: pick(`category = '通識'`),
    pe: pick(`category = '體育'`),
  };
  for (const [k, c] of Object.entries(courses)) assert.ok(c, `found a ${k} course in course_view_115_1`);

  const users = Array.from({ length: USERS }, (_, i) => ({
    id: `${PREFIX}${String(i).padStart(4, '0')}`,
    token: randomBytes(32).toString('hex'),
    majorDept: i % 2 === 0 ? courses.hot!.department : '外系',
  }));
  const now = Date.now();
  const esc = (s: string) => `'${s.replace(/'/g, "''")}'`;
  mkdirSync(at('.generated'), { recursive: true });
  writeFileSync(
    USERS_SQL,
    [
      `DELETE FROM sessions WHERE user_id LIKE '${PREFIX}%';`,
      `DELETE FROM users WHERE id LIKE '${PREFIX}%';`,
      ...users.flatMap((u) => [
        `INSERT INTO users (id, email, password_hash, password_salt, password_iter, name, major_dept, created_at) VALUES (${esc(u.id)}, ${esc(`${u.id}@load.test`)}, 'x', '00', 1, ${esc(u.id)}, ${esc(u.majorDept)}, ${now});`,
        // Same as auth.ts: only the SHA-256 of the cookie token is stored.
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('${createHash('sha256').update(u.token).digest('hex')}', ${esc(u.id)}, ${now}, ${now + 3_600_000});`,
      ]),
    ].join('\n'),
  );
  wrangler('d1', 'execute', 'shichill-users', `--file=${USERS_SQL}`, '--yes');
  return { users, courses: courses as Record<string, PickedCourse> };
}

async function call(method: string, path: string, opts: { token?: string; admin?: boolean; body?: unknown } = {}) {
  const started = performance.now();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Origin: BASE,
      ...(opts.token ? { Cookie: `__Host-session=${opts.token}` } : {}),
      ...(opts.admin ? { Authorization: `Bearer ${ADMIN_TOKEN}` } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, data, ms: performance.now() - started };
}

function startWorker(): ChildProcess {
  return spawn(process.execPath, [WRANGLER, 'dev', `--port=${PORT}`, `--persist-to=${PERSIST}`, `--var=ADMIN_TOKEN:${ADMIN_TOKEN}`], {
    cwd: backendDir,
    stdio: 'ignore',
  });
}

/** Runs inside `finally`, so it must never throw: that would hide the real failure and skip the cleanup after it. */
function stopWorker(p: ChildProcess): void {
  if (!p.pid) return;
  if (p.exitCode !== null) {
    console.warn(`wrangler dev had already exited with code ${p.exitCode}`);
    return;
  }
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else p.kill('SIGTERM');
  } catch (e) {
    console.warn(`could not stop wrangler dev (pid ${p.pid}):`, e instanceof Error ? e.message : e);
  }
}

async function waitForWorker(): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/auth/me`)).status === 401) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`wrangler dev did not answer on ${BASE}`);
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]!;
const setPhase = async (phase: string) => {
  const r = await call('PUT', `/api/admin/phase?semester=${SEM}`, { admin: true, body: { phase } });
  assert.equal(r.status, 200, `set phase ${phase}: ${JSON.stringify(r.data)}`);
};
const setCooldownMinutes = async (minutes: number) => {
  const r = await call('PUT', `/api/admin/cooldown?semester=${SEM}`, { admin: true, body: { minutes } });
  assert.equal(r.status, 200, `set cooldown ${minutes}: ${JSON.stringify(r.data)}`);
};
const enrollAll = (users: { token: string }[]) =>
  Promise.all(users.map((u) => call('POST', '/api/enroll', { token: u.token, body: { semester: SEM } })));

const { users, courses } = setUp();
const ids = Object.values(courses).map((c) => c.serial_no);
const hot = courses.hot!;
const seatsLeft = (c: PickedCourse) => Math.max(0, c.limit_count - c.pre_enrolled);
const hotWinners = Math.min(seatsLeft(hot), USERS);
const capLabel = (c: PickedCourse) => `limit ${c.limit_count}, pre-enrolled ${c.pre_enrolled}, left ${seatsLeft(c)}`;
console.log(`${USERS} users; hot ${hot.serial_no} (${capLabel(hot)}), elective ${courses.elective!.serial_no} (${capLabel(courses.elective!)}), genEd ${courses.genEd!.serial_no}, pe ${courses.pe!.serial_no}`);

const worker = startWorker();
try {
  await waitForWorker();

  for (let i = 0; i < users.length; i += 50) {
    const saved = await Promise.all(
      users.slice(i, i + 50).map((u) =>
        call('PUT', '/api/schedule', {
          token: u.token,
          body: { semester: SEM, majorDept: u.majorDept, scheduledCourseIds: ids, holdingCourseIds: [], settings: {}, baseVersion: 0 },
        }),
      ),
    );
    saved.forEach((r) => assert.equal(r.status, 200, `save schedule: ${JSON.stringify(r.data)}`));
  }

  await setPhase('phase1');
  const first = await enrollAll(users);
  const statuses = first.map((r) => r.status);
  assert.ok(statuses.every((s) => s < 500), `no 5xx: ${JSON.stringify(statuses.filter((s) => s >= 500))}`);
  assert.ok(statuses.every((s) => s === 200), `every submission answered 200: ${[...new Set(statuses)]}`);

  const tally = new Map<string, Map<string, number>>();
  const pairs = new Set<string>();
  first.forEach((r, i) => {
    for (const res of r.data.results as { courseId: string; outcome: string }[]) {
      const t = tally.get(res.courseId) ?? new Map<string, number>();
      tally.set(res.courseId, t.set(res.outcome, (t.get(res.outcome) ?? 0) + 1));
      if (res.outcome === 'enrolled') {
        const key = `${users[i]!.id}/${res.courseId}`;
        assert.ok(!pairs.has(key), `${key} got one seat only`);
        pairs.add(key);
      }
    }
  });
  const count = (id: string, outcome: string) => tally.get(id)?.get(outcome) ?? 0;
  assert.equal(count(hot.serial_no, 'enrolled'), hotWinners, `hot course: exactly ${hotWinners} enrolled (limit - pre-enrolled)`);
  assert.equal(count(hot.serial_no, 'full'), USERS - hotWinners, `hot course: ${USERS - hotWinners} full`);
  for (const c of [courses.hot!, courses.elective!]) {
    assert.ok(count(c.serial_no, 'enrolled') <= seatsLeft(c), `${c.serial_no} not oversold past limit - pre-enrolled`);
    assert.equal(count(c.serial_no, 'enrolled') + count(c.serial_no, 'full'), USERS, `${c.serial_no} answered for everyone`);
  }
  for (const c of [courses.genEd!, courses.pe!]) assert.equal(count(c.serial_no, 'lottery_registered'), USERS, `${c.serial_no} lottery for everyone`);

  const status = await call('GET', `/api/enroll/status?semester=${SEM}`, { token: users[0]!.token });
  assert.equal(status.status, 200, 'status answers');
  const takenOf = (st: typeof status) => Object.fromEntries((st.data.courses as { courseId: string; taken: number }[]).map((c) => [c.courseId, c.taken]));
  const takenBefore = takenOf(status);
  assert.equal(takenBefore[hot.serial_no], hot.pre_enrolled + hotWinners, 'status: hot course taken = pre-enrolled + enrolled');
  const hotStatus = (status.data.courses as { courseId: string; capacity: number }[]).find((c) => c.courseId === hot.serial_no);
  assert.equal(hotStatus?.capacity, hot.limit_count, 'status: hot course capacity = limit_count');

  const latencies = first.map((r) => r.ms);
  console.log('first round:', Object.fromEntries([...tally].map(([id, t]) => [id, Object.fromEntries(t)])));
  console.log(`latency ms  p50 ${pct(latencies, 50).toFixed(0)}  p95 ${pct(latencies, 95).toFixed(0)}  max ${Math.max(...latencies).toFixed(0)}`);

  // A fresh DO starts with the default cooldown: a resubmission right away must be refused, without touching seats.
  const blocked = await call('POST', '/api/enroll', { token: users[0]!.token, body: { semester: SEM } });
  assert.equal(blocked.status, 429, `resubmitting inside the cooldown is 429: ${JSON.stringify(blocked.data)}`);
  assert.ok(typeof blocked.data.cooldownUntil === 'number' && blocked.data.cooldownUntil > Date.now(), '429 carries a future cooldownUntil');
  const cooling = await call('GET', `/api/enroll/status?semester=${SEM}`, { token: users[0]!.token });
  assert.equal(cooling.data.cooldownUntil, blocked.data.cooldownUntil, 'status shows the same cooldownUntil');
  console.log(`cooldown: resubmit refused with 429, ${Math.round((blocked.data.cooldownUntil - Date.now()) / 1000)} s left`);
  // The rounds below resubmit on purpose, so lift the cooldown for the rest of the run.
  await setCooldownMinutes(0);
  assert.equal((await call('GET', `/api/enroll/status?semester=${SEM}`, { token: users[0]!.token })).data.cooldownUntil, null, 'cooldown 0 clears it');

  const again = await enrollAll(users);
  assert.ok(again.every((r) => r.status === 200), 'resubmissions answered 200');
  const againOutcomes = new Set(again.flatMap((r) => (r.data.results as { outcome: string }[]).map((x) => x.outcome)));
  for (const o of againOutcomes) assert.ok(o.startsWith('already_') || o === 'full', `resubmission outcome ${o}`);
  const enrolledAgain = again.flatMap((r) => (r.data.results as { outcome: string }[]).filter((x) => x.outcome === 'already_enrolled')).length;
  assert.equal(enrolledAgain, pairs.size, 'every seat holder gets already_enrolled');
  assert.deepEqual(takenOf(await call('GET', `/api/enroll/status?semester=${SEM}`, { token: users[0]!.token })), takenBefore, 'seat counts unchanged after resubmitting');
  console.log('resubmit outcomes:', [...againOutcomes].join(', '));

  const hotOutcome = (r: (typeof first)[number]) =>
    (r.data.results as { courseId: string; outcome: string }[]).find((x) => x.courseId === hot.serial_no)?.outcome;
  const winners = users.filter((_, i) => hotOutcome(first[i]!) === 'enrolled');
  const losers = users.filter((_, i) => hotOutcome(first[i]!) === 'full');
  const droppers = winners.slice(0, Math.max(1, Math.floor(winners.length / 2)));
  assert.ok(droppers.length > 0 && losers.length > droppers.length, 'enough winners to drop and losers to regrab');
  const withoutHot = ids.filter((id) => id !== hot.serial_no);
  for (let i = 0; i < droppers.length; i += 50) {
    const saved = await Promise.all(
      droppers.slice(i, i + 50).map((u) =>
        call('PUT', '/api/schedule', {
          token: u.token,
          body: { semester: SEM, majorDept: u.majorDept, scheduledCourseIds: withoutHot, holdingCourseIds: [], settings: {}, baseVersion: 1 },
        }),
      ),
    );
    saved.forEach((r) => assert.equal(r.status, 200, `save schedule without the hot course: ${JSON.stringify(r.data)}`));
  }
  const drops = await enrollAll(droppers);
  assert.ok(drops.every((r) => r.status === 200), 'drop submissions answered 200');
  for (const r of drops) {
    const o = hotOutcome(r);
    assert.ok(o === undefined || o === 'dropped', `hot course after removing it from the schedule: ${o}`);
  }
  const regrab = await enrollAll(losers);
  assert.ok(regrab.every((r) => r.status === 200), 'regrab submissions answered 200');
  const regrabbed = regrab.filter((r) => hotOutcome(r) === 'enrolled').length;
  assert.equal(regrabbed, droppers.length, `exactly the ${droppers.length} released seats are taken again`);
  assert.equal(regrab.filter((r) => hotOutcome(r) === 'full').length, losers.length - droppers.length, 'everyone else is still full');
  const afterRegrab = await call('GET', `/api/enroll/status?semester=${SEM}`, { token: losers.at(-1)!.token });
  assert.equal(takenOf(afterRegrab)[hot.serial_no], hot.pre_enrolled + hotWinners, 'hot course taken unchanged: not oversold');
  console.log(
    `drop round: ${droppers.length} dropped ${hot.serial_no}, ${regrabbed} of ${losers.length} regrabbed, taken ${takenOf(afterRegrab)[hot.serial_no]}/${hot.limit_count}`,
  );

  await setPhase('closed');
  const closed = await call('POST', '/api/enroll', { token: users[0]!.token, body: { semester: SEM } });
  assert.ok((closed.data.results as { outcome: string }[]).every((x) => x.outcome === 'not_open'), 'closed: all not_open');

  console.log('ENROLL LOAD TEST PASSED');
} finally {
  stopWorker(worker);
  // Test accounts and seats only live in this isolated state; remove them so nothing is left behind.
  // workerd keeps its files open for a moment after taskkill, and rmSync's own maxRetries does not retry EPERM there.
  rmSync(USERS_SQL, { force: true });
  for (let attempt = 1; ; attempt += 1) {
    try {
      rmSync(PERSIST, { recursive: true, force: true });
      break;
    } catch (e) {
      if (attempt >= 40) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  console.log(`removed test state ${PERSIST}`);
}

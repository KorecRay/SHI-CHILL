import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { resolveLocation } from '../../FRONTEND/src/domain/campusGis.ts';
import { parseTimeLocation } from '../../FRONTEND/src/domain/timeLocation.ts';
import type { CourseRating } from '../../FRONTEND/src/domain/types.ts';
import { RATING_OVERRIDES } from './ratings/rating-overrides.ts';
import { parseCourseInput, rateCourses } from './ratings/ratings.ts';

const BASE = process.env.API_BASE ?? 'http://localhost:8787';
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const STATE = here('../.generated/smoke-user.json');
const SEM = '115-1';

async function call(method: string, path: string, opts: { session?: string; body?: unknown } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Origin: new URL(BASE).origin,
      ...(opts.session ? { Cookie: opts.session } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, data: (await res.json()) as any, headers: res.headers };
}

function sessionOf(res: { headers: Headers }): string {
  const cookie = res.headers.get('set-cookie') ?? '';
  assert.match(cookie, /^__Host-session=[0-9a-f]{64};/, 'session cookie is issued');
  for (const attr of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(attr), `session cookie has ${attr}`);
  return cookie.slice(0, cookie.indexOf(';'));
}

const doc = (ids: string[], baseVersion: number) => ({
  semester: SEM,
  majorDept: '資工系（學）',
  scheduledCourseIds: ids,
  holdingCourseIds: ['3240'],
  settings: { colorMode: 1, showPeriodTime: false },
  baseVersion,
});

if (process.argv.includes('--check-persisted')) {
  const { email, password } = JSON.parse(readFileSync(STATE, 'utf8'));
  const login = await call('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(login.status, 200, 'login after restart');
  const got = await call('GET', `/api/schedule?semester=${SEM}`, { session: sessionOf(login) });
  assert.equal(got.data.version, 1, 'version survives restart');
  assert.deepEqual(got.data.scheduledCourseIds, ['2526'], 'schedule survives restart');
  console.log('persisted schedule OK');
  process.exit(0);
}

const email = `smoke_${Date.now()}@ntnu.edu.tw`;
const password = 'correct-horse';

const reg = await call('POST', '/api/auth/register', { body: { email, password, name: '測試', majorDept: '資工系（學）' } });
assert.equal(reg.status, 201, 'register');
const session = sessionOf(reg);
assert.equal(reg.data.token, undefined, 'token never appears in the body');
assert.equal(reg.data.user.majorDept, '資工系（學）');

assert.equal((await call('POST', '/api/auth/register', { body: { email: email.toUpperCase(), password, name: 'x', majorDept: 'y' } })).status, 409, 'duplicate email is 409, case-insensitive');
assert.equal((await call('POST', '/api/auth/register', { body: { email: 'a@b.c', password: 'short', name: 'x', majorDept: 'y' } })).status, 400, 'short password is 400');
assert.equal((await call('POST', '/api/auth/login', { body: { email, password: 'wrong-password' } })).status, 401, 'wrong password is 401');
assert.equal((await call('POST', '/api/auth/login', { body: { email, password } })).status, 200, 'login');
assert.equal((await call('GET', '/api/auth/me', { session })).data.user.email, email, 'me');
assert.equal((await call('GET', '/api/auth/me', { session: session + 'x' })).status, 401, 'tampered token is 401');

const second = sessionOf(await call('POST', '/api/auth/login', { body: { email, password } }));
assert.equal((await call('POST', '/api/auth/logout', { session: second })).status, 200, 'logout');
assert.equal((await call('GET', '/api/auth/me', { session: second })).status, 401, 'logged-out token is revoked');
assert.equal((await call('GET', '/api/auth/me', { session })).status, 200, 'logout revokes only that session');
assert.equal((await call('POST', '/api/auth/logout')).status, 200, 'logout without a token is a no-op');
assert.equal((await call('GET', `/api/schedule?semester=${SEM}`)).status, 401, 'schedule needs auth');

const src = new DatabaseSync(':memory:');
src.exec(readFileSync(here('../../FRONTEND/src/data/sql/courses.sql'), 'utf8'));
const count = (sql: string, ...p: string[]) => Number((src.prepare(sql).get(...p) as { n: number }).n);

const all = await call('GET', `/api/courses?semester=${SEM}&pageSize=5`);
assert.equal(all.data.total, count('SELECT COUNT(*) n FROM courses'), 'unfiltered total matches source');
assert.equal(all.data.items.length, 5, 'page size honoured');

const dept = await call('GET', `/api/courses?semester=${SEM}&pageSize=10&dept=${encodeURIComponent('資工系（學）')}`);
assert.ok(dept.data.total > 0, 'dept filter finds courses');
assert.equal(dept.data.total, count('SELECT COUNT(*) n FROM courses WHERE department = ?', '資工系（學）'), 'dept filter matches source');

const KEYWORD = '體育';
const q = await call('GET', `/api/courses?semester=${SEM}&pageSize=10&q=${encodeURIComponent(KEYWORD)}`);
// building_names is not in courses.sql: derive it the way import-courses.ts does, then match the same fields the API searches.
const keywordHits = (src.prepare('SELECT * FROM courses').all() as Record<string, string | null>[]).filter((r) => {
    const buildings = parseTimeLocation(r.time_location ?? '').map((s) => resolveLocation(s.location).buildingName ?? '');
    return [r.course_name, r.teacher, r.course_code, r.serial_no, r.course_name_en, r.time_location, ...buildings].some((v) =>
        (v ?? '').includes(KEYWORD),
    );
}).length;
assert.equal(q.data.total, keywordHits, 'keyword filter matches source, including time_location and building_names');

const rows = src.prepare('SELECT time_location FROM courses').all() as { time_location: string }[];
const tuesdayP2 = rows.filter((r) => parseTimeLocation(r.time_location).some((s) => s.day === 2 && s.period === '2')).length;
const slot = await call('GET', `/api/courses?semester=${SEM}&pageSize=10&day=2&period=2`);
assert.equal(slot.data.total, tuesdayP2, 'day/period filter matches parsed time_location');

const inPeriods = (day: number | null, periods: string[]) =>
  rows.filter((r) => parseTimeLocation(r.time_location).some((s) => (day === null || s.day === day) && periods.includes(s.period))).length;
const tue23 = await call('GET', `/api/courses?semester=${SEM}&pageSize=10&day=2&period=2,3`);
assert.equal(tue23.data.total, inPeriods(2, ['2', '3']), 'multi-period filter is OR within the chosen day');
const anyDay = await call('GET', `/api/courses?semester=${SEM}&pageSize=10&period=1,2,A`);
assert.equal(anyDay.data.total, inPeriods(null, ['1', '2', 'A']), 'multi-period filter without a day');
assert.equal((await call('GET', `/api/courses?semester=${SEM}&period=1,Z`)).status, 400, 'unknown period is 400');

const byIds = (ids: string[]) => call('GET', `/api/courses/by-ids?semester=${SEM}&ids=${ids.join(',')}`);
const picked = await byIds(['3240', 'missing', '2526', '3240']);
assert.deepEqual(picked.data.map((c: { id: string }) => c.id), ['3240', '2526'], 'by-ids keeps request order, drops unknown and duplicate ids');
assert.equal(picked.data[0].type, '體育', 'by-ids returns full Course objects');
const many = (src.prepare('SELECT serial_no FROM courses ORDER BY serial_no DESC LIMIT 10').all() as { serial_no: string }[]).map((r) => r.serial_no);
assert.deepEqual((await byIds(many)).data.map((c: { id: string }) => c.id), many, 'by-ids keeps order for a batch of ids');
assert.deepEqual((await byIds([])).data, [], 'by-ids with no ids is []');
assert.equal((await byIds(Array.from({ length: 601 }, (_, i) => `x${i}`))).status, 400, 'by-ids caps at 600');

const sourceCourses = (src.prepare('SELECT * FROM courses').all() as Record<string, unknown>[]).map(parseCourseInput);
const expectedRatings = new Map(
    rateCourses(sourceCourses, RATING_OVERRIDES[SEM]).map((r, i): [string, CourseRating] => [
        sourceCourses[i]!.serial_no,
        { difficulty: r.difficulty, homework: r.homework, examProject: r.exam_project, gain: r.gain },
    ]),
);
const expectedRating = (serial: string) => expectedRatings.get(serial);
const rating3004: CourseRating = (await byIds(['3004'])).data[0].rating;
assert.deepEqual(rating3004, expectedRating('3004'), 'by-ids rating matches rateCourses');
assert.equal(rating3004.difficulty, 3.0, '3004 difficulty override applied');
assert.equal(rating3004.examProject, 2.5, '3004 exam_project override applied');
const ratedPage = (await call('GET', `/api/courses?semester=${SEM}&pageSize=10`)).data.items as { id: string; rating: CourseRating | null }[];
for (const c of ratedPage) {
    assert.deepEqual(c.rating, expectedRating(c.id), `course ${c.id} rating matches rateCourses`);
    for (const v of Object.values(c.rating ?? {})) assert.ok(v >= 1 && v <= 5, `course ${c.id} rating ${v} within 1.0-5.0`);
}

const depts = await call('GET', `/api/courses/depts?semester=${SEM}`);
assert.equal(depts.data.length, count('SELECT COUNT(DISTINCT department) n FROM courses'), 'depts');
assert.equal((await call('GET', '/api/courses?semester=999-9')).status, 400, 'unknown semester is 400');
assert.equal((await call('GET', '/api/courses?semester=115-1;DROP TABLE x')).status, 400, 'semester never reaches SQL');

const empty = await call('GET', `/api/schedule?semester=${SEM}`, { session });
assert.equal(empty.data.version, 0, 'new user starts at version 0');

const first = await call('PUT', '/api/schedule', { session, body: doc(['2526'], 0) });
assert.equal(first.status, 200, 'first put');
assert.equal(first.data.version, 1);

const stale = await call('PUT', '/api/schedule', { session, body: doc(['9999'], 0) });
assert.equal(stale.status, 409, 'stale baseVersion is 409');
assert.deepEqual(stale.data.current.scheduledCourseIds, ['2526'], '409 returns the newer doc');

const got = await call('GET', `/api/schedule?semester=${SEM}`, { session });
assert.deepEqual(got.data.scheduledCourseIds, ['2526'], 'stale write did not land');
assert.deepEqual(got.data.settings, { colorMode: 1, showPeriodTime: false }, 'settings round-trip');

assert.equal((await call('PUT', '/api/schedule', { session, body: { ...doc([], 1), scheduledCourseIds: 'nope' } })).status, 400, 'malformed body is 400');

const seats = await call('GET', `/api/enroll/seats?semester=${SEM}&ids=2526,missing`);
assert.equal(seats.status, 200, 'seats needs no login');
assert.deepEqual(seats.data.map((s: { courseId: string }) => s.courseId), ['2526'], 'seats drops unknown ids');
const status = await call('GET', `/api/enroll/status?semester=${SEM}`, { session });
const statusOf2526 = status.data.courses.find((s: { courseId: string }) => s.courseId === '2526');
assert.equal(seats.data[0].taken, statusOf2526.taken, 'seats and status show the same taken');
assert.equal(seats.data[0].capacity, statusOf2526.capacity, 'seats and status show the same capacity');
assert.equal(seats.data[0].strategy, statusOf2526.strategy, 'seats and status show the same strategy');
// 通識 is lottery in phase1, fcfs in phase2; a course nobody registered for must still say so, since lotteryEntries is 0.
const generalIds = (src.prepare(
    `SELECT serial_no FROM courses WHERE course_type = '通' AND department NOT IN ('普通體育', '共同科') ORDER BY serial_no LIMIT 5`,
).all() as { serial_no: string }[]).map((r) => r.serial_no);
const emptyGeneral = (await call('GET', `/api/enroll/seats?semester=${SEM}&ids=${generalIds.join(',')}`)).data.find(
    (s: { lotteryEntries: number }) => s.lotteryEntries === 0,
);
assert.ok(emptyGeneral, 'found a 通識 course with no lottery entries');
const expectedGeneral = { closed: null, phase1: 'lottery', phase2: 'fcfs' }[status.data.phase as 'closed' | 'phase1' | 'phase2'];
assert.equal(emptyGeneral.strategy, expectedGeneral, `unregistered 通識 course has strategy ${expectedGeneral} in ${status.data.phase}`);
assert.equal(
    (await call('GET', `/api/enroll/seats?semester=${SEM}&ids=${Array.from({ length: 101 }, (_, i) => `x${i}`).join(',')}`)).status,
    400,
    'seats caps at 100 ids',
);
assert.ok(!('選修人數' in picked.data[0].raw), 'raw no longer carries the frozen 選修人數');

// The original bug: a course removed from the schedule kept its seat. Submitting now syncs the schedule and drops it.
// A separate user, so the main user's schedule stays at version 1 for --check-persisted.
if (status.data.phase === 'closed') {
    console.log('enroll drop scenario skipped: phase is closed');
} else {
    const DROP_ID = '2689'; // 選修 with plenty of seats: fcfs in phase1 and phase2.
    const dropper = sessionOf(
        await call('POST', '/api/auth/register', {
            body: { email: `drop_${Date.now()}@ntnu.edu.tw`, password, name: '退選', majorDept: '資工系（學）' },
        }),
    );
    const takenOf = async () => (await call('GET', `/api/enroll/seats?semester=${SEM}&ids=${DROP_ID}`)).data[0].taken as number;
    const save = async (ids: string[], baseVersion: number) =>
        assert.equal((await call('PUT', '/api/schedule', { session: dropper, body: { ...doc(ids, baseVersion), holdingCourseIds: [] } })).status, 200);
    const statusRow = async () =>
        (await call('GET', `/api/enroll/status?semester=${SEM}`, { session: dropper })).data.courses.find(
            (s: { courseId: string }) => s.courseId === DROP_ID,
        );

    assert.equal((await call('POST', '/api/enroll', { session: dropper, body: { semester: SEM } })).status, 400, 'empty schedule holding nothing is 400');
    await save([DROP_ID], 0);
    const added = await call('POST', '/api/enroll', { session: dropper, body: { semester: SEM } });
    assert.equal(added.data.results[0].outcome, 'enrolled', 'grabbed the seat');
    const takenWhileHeld = await takenOf();

    await save([], 1);
    const pending = await statusRow();
    assert.deepEqual([pending?.inSchedule, pending?.held], [false, true], 'removed from schedule but still held: pending drop');
    assert.equal(await takenOf(), takenWhileHeld, 'saving the schedule alone does not release the seat');

    const synced = await call('POST', '/api/enroll', { session: dropper, body: { semester: SEM } });
    assert.equal(synced.status, 200, 'empty schedule still submits while holding a course');
    const dropped = synced.data.results.find((r: { courseId: string }) => r.courseId === DROP_ID);
    assert.equal(dropped?.outcome, 'dropped', 'submit drops the course');
    assert.ok(dropped.name, 'dropped result carries the course name');
    assert.equal(await takenOf(), takenWhileHeld - 1, 'drop releases the seat');
    assert.equal(await statusRow(), undefined, 'neither scheduled nor held: gone from status');
}

const map = await call('GET', `/api/curriculum?dept=${encodeURIComponent('資工系（學）')}`);
assert.equal(map.status, 200, 'curriculum needs no login');
assert.equal(map.data.deptCode, 'SU47', 'department name maps to the curriculum dept_code');
assert.deepEqual(
    map.data.required,
    { common: 32, deptRequired: 15, deptElective: 54, free: 27, total: 128 },
    '資工 115 graduation credits',
);
assert.ok(map.data.courses.some((c: { code: string; section: string }) => c.code === 'CSU0001' && c.section === 'dept_required'), 'map lists its courses');
assert.ok(map.data.commonGroups.length > 0, 'map carries the common-required groups');
const noMap = await call('GET', `/api/curriculum?dept=${encodeURIComponent('不存在系')}`);
assert.equal(noMap.status, 404, 'unknown department has no map');
assert.equal(noMap.data.error, '此系所目前沒有修課地圖');

assert.equal((await call('GET', '/api/credits')).status, 401, 'credits need auth');
assert.deepEqual((await call('GET', '/api/credits', { session })).data, { takenCodes: [], custom: [], version: 0 }, 'no credit record yet');
const record = { takenCodes: ['CSU0001', 'CSU0013'], custom: [{ id: 'c1', name: '網球', credits: 2, bucket: 'free' }] };
const savedCredits = await call('PUT', '/api/credits', { session, body: { ...record, baseVersion: 0 } });
assert.deepEqual([savedCredits.status, savedCredits.data.version], [200, 1], 'credits saved');
assert.deepEqual((await call('GET', '/api/credits', { session })).data, { ...record, version: 1 }, 'credits read back unchanged');
const staleCredits = await call('PUT', '/api/credits', { session, body: { takenCodes: [], custom: [], baseVersion: 0 } });
assert.equal(staleCredits.status, 409, 'stale credits baseVersion is 409');
assert.deepEqual(staleCredits.data.current, { ...record, version: 1 }, '409 returns the newer credit record');
const badBucket = { ...record, custom: [{ id: 'c2', name: 'x', credits: 2, bucket: 'other' }], baseVersion: 1 };
assert.equal((await call('PUT', '/api/credits', { session, body: badBucket })).status, 400, 'unknown bucket is 400');
const slotted = { takenCodes: [], custom: [{ id: 'c3', name: '中文閱讀與思辨', credits: 2, bucket: 'common', slot: 'chinese' }] };
const savedSlot = await call('PUT', '/api/credits', { session, body: { ...slotted, baseVersion: 1 } });
assert.equal(savedSlot.status, 200, 'common slot saved');
assert.deepEqual((await call('GET', '/api/credits', { session })).data.custom, slotted.custom, 'common slot read back');
const badSlot = { takenCodes: [], custom: [{ id: 'c4', name: 'x', credits: 2, bucket: 'common', slot: 'ge:moon' }], baseVersion: 2 };
assert.equal((await call('PUT', '/api/credits', { session, body: badSlot })).status, 400, 'unknown common slot is 400');

const pre = await fetch(BASE + '/api/schedule', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'PUT' } });
assert.equal(pre.headers.get('access-control-allow-origin'), null, 'no CORS grant for other origins');
const formPost = await fetch(BASE + '/api/auth/logout', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, body: '{}' });
assert.equal(formPost.status, 403, 'cross-origin form-style POST is rejected');
assert.equal(empty.headers.get('cache-control'), 'no-store', 'API responses are not cached');
assert.equal(empty.headers.get('x-content-type-options'), 'nosniff', 'API sends security headers');

mkdirSync(here('../.generated'), { recursive: true });
writeFileSync(STATE, JSON.stringify({ email, password }));
console.log('smoke OK');

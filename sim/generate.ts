import { pbkdf2Sync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseTimeLocation } from '../FRONTEND/src/domain/timeLocation.ts';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SCRIPT), '..');
const COURSES_SQL = resolve(ROOT, 'FRONTEND/src/data/sql/courses.sql');
const CURRICULUM_SQL = resolve(ROOT, 'FRONTEND/src/data/curriculum/curriculum_maps.sql');
const OUT_DIR = resolve(ROOT, 'sim/data');

const PASSWORD_PLAIN = 'asdfqwer';
const PBKDF2_ITERATIONS = 100_000;
const ACCOUNTS_PER_DEPT = 60;
// Grade distribution per 60 accounts: 15, 15, 15, 15
const GRADE_QUOTAS: readonly { grade: 1 | 2 | 3 | 4; yearPrefix: string; count: number }[] = [
  { grade: 1, yearPrefix: '415', count: 15 },
  { grade: 2, yearPrefix: '414', count: 15 },
  { grade: 3, yearPrefix: '413', count: 15 },
  { grade: 4, yearPrefix: '412', count: 15 },
];
const SERIAL_START = 900;

const MORNING_PERIODS = new Set(['0', '1', '2', '3', '4']);
const EVENING_PERIODS = new Set(['A', 'B', 'C', 'D']);

const MAU0180_DEPTS = new Set([
  '物理系（學）',
  '化學系（學）',
  '地科系（學）',
  '資工系（學）',
  '機電系（學）',
  '電機系（學）',
  '車能學位學程（學）',
  '工教系（學）',
  '光電學位學程（學）',
]);

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

interface RawCourse {
  serial_no: string;
  course_code: string;
  dept_code: string;
  department: string;
  grade: string;
  course_name: string;
  credit: number;
  course_type: string;
  limit_count: number;
  enrolled_count: number;
  time_location: string;
}

interface ParsedCourse extends RawCourse {
  category: '必修' | '選修' | '通識' | '體育' | '共同';
  slotKeys: string[];
  morningSlots: number;
  afternoonSlots: number;
  eveningSlots: number;
  days: number[];
}

function categorize(c: RawCourse): ParsedCourse['category'] {
  if (c.department === '普通體育') return '體育';
  if (c.department === '共同科') return '共同';
  if (c.course_type === '通') return '通識';
  if (c.course_type === '必') return '必修';
  return '選修';
}

function sqlLit(v: string | number | null): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${v.replace(/'/g, "''")}'`;
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function main() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(COURSES_SQL, 'utf8'));
  db.exec(readFileSync(CURRICULUM_SQL, 'utf8'));

  // 1. Load 37 undergraduate departments from curriculum_maps matched to courses.department
  const depts = db
    .prepare(
      `SELECT m.dept_code AS deptCode,
              (SELECT c.department FROM courses c WHERE c.dept_code = m.dept_code AND c.department LIKE '%（學）' LIMIT 1) AS majorDept
       FROM curriculum_maps m
       GROUP BY m.dept_code
       HAVING majorDept IS NOT NULL
       ORDER BY m.dept_code`,
    )
    .all() as { deptCode: string; majorDept: string }[];

  // 2. Load curriculum course codes per dept for Grades 2-4 takenCodes
  const curriculumCodesByDept = new Map<string, string[]>();
  const ccRows = db.prepare(`SELECT DISTINCT dept_code, course_code FROM curriculum_courses WHERE course_code <> ''`).all() as {
    dept_code: string;
    course_code: string;
  }[];
  for (const r of ccRows) {
    const list = curriculumCodesByDept.get(r.dept_code) ?? [];
    list.push(r.course_code);
    curriculumCodesByDept.set(r.dept_code, list);
  }

  // 3. Load and parse all courses
  const rawCourses = db
    .prepare(
      `SELECT serial_no, course_code, dept_code, department, grade, course_name,
              COALESCE(credit, 0) AS credit, course_type,
              COALESCE(limit_count, 0) AS limit_count,
              COALESCE(enrolled_count, 0) AS enrolled_count,
              time_location
       FROM courses`,
    )
    .all() as unknown as RawCourse[];

  const courses: ParsedCourse[] = rawCourses
    .map((c) => {
      const slots = parseTimeLocation(c.time_location ?? '');
      let morningSlots = 0;
      let afternoonSlots = 0;
      let eveningSlots = 0;
      const daySet = new Set<number>();
      for (const s of slots) {
        daySet.add(s.day);
        if (MORNING_PERIODS.has(s.period)) morningSlots++;
        else if (EVENING_PERIODS.has(s.period)) eveningSlots++;
        else afternoonSlots++;
      }
      return {
        ...c,
        category: categorize(c),
        slotKeys: slots.map((s) => `${s.day}-${s.period}`),
        morningSlots,
        afternoonSlots,
        eveningSlots,
        days: [...daySet],
      };
    })
    .filter((c) => c.slotKeys.length > 0 && c.limit_count > 0);

  // Build pools
  const byDeptRequired = new Map<string, ParsedCourse[]>();
  const byDeptElective = new Map<string, ParsedCourse[]>();
  const commonCourses: ParsedCourse[] = [];
  const freshmanChinese: ParsedCourse[] = [];
  const freshmanEnglish: ParsedCourse[] = [];
  const allGenEd: ParsedCourse[] = [];
  const allPe: ParsedCourse[] = [];
  const allElectives: ParsedCourse[] = [];
  const mau0180Courses: ParsedCourse[] = [];

  for (const c of courses) {
    if (c.course_code === 'MAU0180') mau0180Courses.push(c);
    if (c.category === '通識') {
      allGenEd.push(c);
    } else if (c.category === '體育') {
      allPe.push(c);
    } else if (c.category === '共同') {
      commonCourses.push(c);
      if (c.course_name === '中文閱讀與思辨') freshmanChinese.push(c);
      else if (c.course_name.startsWith('英文（一）')) freshmanEnglish.push(c);
    } else if (c.category === '必修') {
      const list = byDeptRequired.get(c.department) ?? [];
      list.push(c);
      byDeptRequired.set(c.department, list);
    } else {
      allElectives.push(c);
      const list = byDeptElective.get(c.department) ?? [];
      list.push(c);
      byDeptElective.set(c.department, list);
    }
  }

  // Sort hot pools for realistic oversubscribed lottery
  const hotGenEd = [...allGenEd]
    .sort((a, b) => b.enrolled_count - a.enrolled_count || a.limit_count - b.limit_count || a.serial_no.localeCompare(b.serial_no))
    .slice(0, 15);
  const hotPe = [...allPe]
    .sort((a, b) => b.enrolled_count - a.enrolled_count || a.limit_count - b.limit_count || a.serial_no.localeCompare(b.serial_no))
    .slice(0, 10);

  const prefixSerial = new Map<string, number>();
  const now = Date.now();
  const lotteryCounts = new Map<string, number>();
  const courseById = new Map(courses.map((c) => [c.serial_no, c]));

  interface SimRow {
    id: string;
    email: string;
    passwordHash: string;
    passwordSalt: string;
    passwordIter: number;
    name: string;
    majorDept: string;
    deptCode: string;
    studentId: string;
    grade: number;
    scheduleJson: string;
    totalCredits: number;
    requiredCredits: number;
    lotteryCount: number;
    scheduledIds: string[];
  }

  const simRows: SimRow[] = [];
  console.log(`Generating ${depts.length * ACCOUNTS_PER_DEPT} simulated accounts across ${depts.length} departments...`);

  for (const { deptCode, majorDept } of depts) {
    const deptDigits = /\d{2}$/.test(deptCode) ? deptCode.slice(-2) : '00';

    for (const gq of GRADE_QUOTAS) {
      for (let idx = 0; idx < gq.count; idx++) {
        const prefix = `${gq.yearPrefix}${deptDigits}`;
        const serial = (prefixSerial.get(prefix) ?? SERIAL_START) + 1;
        prefixSerial.set(prefix, serial);

        const studentId = `${prefix}${String(serial).padStart(3, '0')}S`;
        const id = `sim_${studentId}`;
        const email = `${studentId}@ntnu.edu.tw`;
        const rng = mulberry32(fnv1a32(studentId));

        // Deterministic 16-byte salt from seed + PBKDF2-SHA256 matching auth.ts
        const saltBytes = new Uint8Array(16);
        for (let b = 0; b < 16; b++) saltBytes[b] = Math.floor(rng() * 256);
        const passwordSalt = Buffer.from(saltBytes).toString('hex');
        const passwordHash = pbkdf2Sync(PASSWORD_PLAIN, saltBytes, PBKDF2_ITERATIONS, 32, 'sha256').toString('hex');

        // Schedule picking (16..24 credits, 0 conflicts)
        const targetCredits = 16 + Math.floor(rng() * 8); // 16..23
        const maxCredits = 25;
        const usedSlots = new Set<string>();
        const usedCodes = new Set<string>();
        const picked: ParsedCourse[] = [];
        let totalCredits = 0;
        let myMorning = 0;
        let myAfternoon = 0;
        const daySlots = new Map<number, number>();

        const canPick = (c: ParsedCourse): boolean => {
          if (totalCredits + c.credit > maxCredits) return false;
          if (c.course_code && usedCodes.has(c.course_code)) return false;
          return c.slotKeys.every((k) => !usedSlots.has(k));
        };
        const take = (c: ParsedCourse) => {
          picked.push(c);
          if (c.course_code) usedCodes.add(c.course_code);
          c.slotKeys.forEach((k) => usedSlots.add(k));
          totalCredits += c.credit;
          myMorning += c.morningSlots;
          myAfternoon += c.afternoonSlots;
          for (const d of c.days) daySlots.set(d, (daySlots.get(d) ?? 0) + 1);
        };

        const scoreCourse = (c: ParsedCourse): number => {
          let score = rng() * 8;
          // Strongly avoid evening slots unless no choice
          score -= c.eveningSlots * 60;
          // Balance morning vs afternoon
          const diff = myMorning - myAfternoon; // >0 means too many morning slots
          score += diff * (c.afternoonSlots - c.morningSlots) * 6;
          if (myMorning >= 4 && myAfternoon === 0 && c.morningSlots > 0 && c.afternoonSlots === 0) score -= 50;
          if (myAfternoon >= 4 && myMorning === 0 && c.afternoonSlots > 0 && c.morningSlots === 0) score -= 50;
          // Spread across days (Mon-Fri)
          for (const d of c.days) {
            const cur = daySlots.get(d) ?? 0;
            if (cur === 0) score += 6;
            else if (cur >= 2) score -= 4;
          }
          return score;
        };

        const pickBest = (pool: readonly ParsedCourse[]): ParsedCourse | null => {
          let best: ParsedCourse | null = null;
          let bestScore = -Infinity;
          for (const c of pool) {
            if (!canPick(c)) continue;
            const s = scoreCourse(c);
            if (s > bestScore) {
              bestScore = s;
              best = c;
            }
          }
          return best;
        };

        // A. Dept required (match grade first, then blank grade, then others)
        const deptReqRaw = [...(byDeptRequired.get(majorDept) ?? [])];
        if (gq.grade === 1 && MAU0180_DEPTS.has(majorDept)) {
          deptReqRaw.push(...mau0180Courses);
        }
        const reqGradeMatch = deptReqRaw.filter((c) => c.grade === String(gq.grade));
        const reqOther = deptReqRaw.filter((c) => c.grade !== String(gq.grade));
        const reqTarget = gq.grade <= 2 ? 3 : 2;
        let reqPicked = 0;
        for (let i = 0; i < reqTarget; i++) {
          const c = pickBest(reqGradeMatch) ?? pickBest(reqOther);
          if (!c) break;
          take(c);
          reqPicked++;
        }

        // B. Freshman required common courses: 中文閱讀與思辨 + 英文（一）
        if (gq.grade === 1) {
          const zh = pickBest(freshmanChinese);
          if (zh) take(zh);
          const en = pickBest(freshmanEnglish);
          if (en) take(en);
        } else if (gq.grade === 2 && rng() < 0.4) {
          const cm = pickBest(commonCourses);
          if (cm) take(cm);
        }

        // C. Dept electives
        const deptElec = byDeptElective.get(majorDept) ?? [];
        const elecTarget = gq.grade === 1 ? 1 : gq.grade === 2 ? 2 : 3;
        for (let i = 0; i < elecTarget && totalCredits < targetCredits - 4; i++) {
          const c = pickBest(deptElec);
          if (!c) break;
          take(c);
        }

        // D. Lottery: General Ed (1-3 courses, 70% weighted to hotGenEd, balanced time-of-day)
        const genEdTarget = 1 + Math.floor(rng() * 3); // 1..3
        for (let i = 0; i < genEdTarget && totalCredits < maxCredits - 1; i++) {
          const pool = rng() < 0.7 ? hotGenEd : allGenEd;
          const candidate = pickBest(pool) ?? pickBest(allGenEd);
          if (candidate) {
            take(candidate);
            lotteryCounts.set(candidate.serial_no, (lotteryCounts.get(candidate.serial_no) ?? 0) + 1);
          }
        }

        // E. Lottery: PE (0-1 course, 75% chance, 70% weighted to hotPe)
        if (rng() < 0.75) {
          const pool = rng() < 0.7 ? hotPe : allPe;
          const candidate = pickBest(pool) ?? pickBest(allPe);
          if (candidate) {
            take(candidate);
            lotteryCounts.set(candidate.serial_no, (lotteryCounts.get(candidate.serial_no) ?? 0) + 1);
          }
        }

        // F. Fill up to >= 16 credits if still under
        while (totalCredits < 16) {
          const c = pickBest(deptElec) ?? pickBest(allElectives);
          if (!c) break;
          take(c);
        }

        // Prior takenCodes for Grades 2-4
        const deptCurrCodes = curriculumCodesByDept.get(deptCode) ?? [];
        const availablePrior = deptCurrCodes.filter((code) => !usedCodes.has(code));
        const priorCount = gq.grade === 1 ? 0 : gq.grade === 2 ? 6 : gq.grade === 3 ? 12 : 18;
        const takenCodes = shuffle(availablePrior, rng).slice(0, priorCount);
        if (gq.grade >= 2) {
          if (!takenCodes.includes('00UA7A1')) takenCodes.push('00UA7A1');
          if (!takenCodes.includes('00UB7A1')) takenCodes.push('00UB7A1');
        }

        const requiredCredits = picked
          .filter((c) => c.category === '必修' || (c.course_code === 'MAU0180' && MAU0180_DEPTS.has(majorDept)))
          .reduce((acc, c) => acc + c.credit, 0);
        const lotteryCount = picked.filter((c) => c.category === '通識' || c.category === '體育').length;

        const scheduleJson = JSON.stringify({
          scheduledCourseIds: picked.map((c) => c.serial_no),
          takenCodes,
          totalCredits,
        });

        simRows.push({
          id,
          email,
          passwordHash,
          passwordSalt,
          passwordIter: PBKDF2_ITERATIONS,
          name: studentId,
          majorDept,
          deptCode,
          studentId,
          grade: gq.grade,
          scheduleJson,
          totalCredits,
          requiredCredits,
          lotteryCount,
          scheduledIds: picked.map((c) => c.serial_no),
        });
      }
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });

  // Write sim_accounts.sql (chunked 10 rows per INSERT for safe D1 execution)
  const sqlChunks: string[] = [
    `-- Simulated undergraduate accounts (${depts.length} depts x ${ACCOUNTS_PER_DEPT} = ${simRows.length} accounts).`,
    '-- Password for all accounts: asdfqwer',
    'DELETE FROM sim_accounts;',
  ];
  const CHUNK_SIZE = 10;
  for (let i = 0; i < simRows.length; i += CHUNK_SIZE) {
    const slice = simRows.slice(i, i + CHUNK_SIZE);
    const values = slice
      .map(
        (r) =>
          `(${sqlLit(r.id)}, ${sqlLit(r.email)}, ${sqlLit(r.passwordHash)}, ${sqlLit(r.passwordSalt)}, ${r.passwordIter}, ${sqlLit(r.name)}, ${sqlLit(r.majorDept)}, ${sqlLit(r.studentId)}, ${r.grade}, ${sqlLit(r.scheduleJson)}, ${now}, NULL)`,
      )
      .join(',\n');
    sqlChunks.push(
      `INSERT INTO sim_accounts (id, email, password_hash, password_salt, password_iter, name, major_dept, student_id, grade, schedule_json, created_at, promoted_at) VALUES\n${values};`,
    );
  }
  const sqlOut = resolve(OUT_DIR, 'sim_accounts.sql');
  writeFileSync(sqlOut, sqlChunks.join('\n\n'), 'utf8');

  // Write accounts_list.csv
  const csvHeader = ['系所', '系所代碼', '年級', '學號', 'Email', '密碼', '總學分', '必修學分', '抽籤課數', '已排課號'].join(',');
  const csvBody = simRows.map((r) =>
    [r.majorDept, r.deptCode, r.grade, r.studentId, r.email, PASSWORD_PLAIN, r.totalCredits, r.requiredCredits, r.lotteryCount, r.scheduledIds.join(';')].map(csvCell).join(','),
  );
  const csvOut = resolve(OUT_DIR, 'accounts_list.csv');
  writeFileSync(csvOut, [csvHeader, ...csvBody].join('\n'), 'utf8');

  // Write lottery_preview.csv
  const lotteryHeader = ['課號', '課程代碼', '課程名稱', '類別', '限修人數', '模擬登記人數', '超額倍數'].join(',');
  const lotteryBody = [...lotteryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([serial, cnt]) => {
      const c = courseById.get(serial)!;
      const ratio = c.limit_count > 0 ? (cnt / c.limit_count).toFixed(2) : 'N/A';
      return [serial, c.course_code, c.course_name, c.category, c.limit_count, cnt, ratio].map(csvCell).join(',');
    });
  const lotteryOut = resolve(OUT_DIR, 'lottery_preview.csv');
  writeFileSync(lotteryOut, [lotteryHeader, ...lotteryBody].join('\n'), 'utf8');

  const oversubscribed = [...lotteryCounts.entries()].filter(([id, cnt]) => cnt > (courseById.get(id)?.limit_count ?? 0)).length;
  const under16 = simRows.filter((r) => r.totalCredits < 16).length;
  console.log(`Done! Generated ${simRows.length} accounts.`);
  console.log(`- SQL:     ${sqlOut}`);
  console.log(`- List:    ${csvOut}`);
  console.log(`- Lottery: ${lotteryOut} (${oversubscribed} oversubscribed courses out of ${lotteryCounts.size} drawn)`);
  console.log(`- Accounts < 16 credits: ${under16}`);
}

main();

export const RATING_AXES = ['difficulty', 'homework', 'exam_project', 'gain'] as const;

export type RatingAxis = (typeof RATING_AXES)[number];
export type Rating = Record<RatingAxis, number>;
/** Added to the running score, may be negative. */
export type RatingDelta = Partial<Rating>;
/** Replaces the final score, must be a valid 1.0–5.0 score. */
export type RatingOverride = Partial<Rating>;
export type CourseCategory = '體育' | '共同' | '通識' | '必修' | '選修';

export interface CourseInput {
  serial_no: string;
  department: string;
  course_type: string;
  course_name: string;
  limit_count: number | null;
  enrolled_count: number | null;
}

export function parseCourseInput(row: Record<string, unknown>): CourseInput {
  const text = (field: string, required: boolean): string => {
    const v = row[field];
    if (typeof v === 'string' && (v !== '' || !required)) return v;
    if ((v === null || v === undefined) && !required) return '';
    throw new Error(`Course ${String(row.serial_no)}: expected ${required ? 'non-empty ' : ''}string for ${field}`);
  };
  const int = (field: string): number | null => {
    const v = row[field];
    if (v === null || v === undefined) return null;
    if (typeof v === 'number' && Number.isInteger(v)) return v;
    throw new Error(`Course ${String(row.serial_no)}: expected integer or null for ${field}`);
  };
  return {
    serial_no: text('serial_no', true),
    department: text('department', false),
    course_type: text('course_type', false),
    course_name: text('course_name', true),
    limit_count: int('limit_count'),
    enrolled_count: int('enrolled_count'),
  };
}

const BASE_SCORE = 3.0;
const NOISE_SIGMA = 0.6;
const POPULAR_FILL_RATIO = 0.95;

const CATEGORY_DELTAS: Record<CourseCategory, RatingDelta> = {
  '必修': { difficulty: 0.4, homework: 0.3, exam_project: 0.4, gain: 0.2 },
  '選修': { gain: 0.2 },
  '共同': { difficulty: -0.2, homework: -0.3, exam_project: -0.2, gain: -0.1 },
  '通識': { difficulty: -0.5, homework: -0.5, exam_project: -0.6 },
  '體育': { difficulty: -0.9, homework: -1.2, exam_project: -1.0, gain: 0.1 },
};

interface KeywordClueGroup {
  readonly keywords: readonly string[];
  readonly delta: RatingDelta;
}

const KEYWORD_CLUE_GROUPS: readonly KeywordClueGroup[] = [
  {
    keywords: ['微積分', '物理', '化學', '演算法', '統計', '線性代數'],
    delta: { difficulty: 0.5, exam_project: 0.5 },
  },
  {
    keywords: ['欣賞', '電影', '休閒', '生活', '藝術', '音樂'],
    delta: { difficulty: -0.5, homework: -0.5, exam_project: -0.5 },
  },
  {
    keywords: ['專題', '實驗', '實習', '實務', '應用', '物聯網'],
    delta: { homework: 0.4, exam_project: 0.3 },
  },
];

const POPULAR_DELTA: RatingDelta = { difficulty: -0.2, gain: 0.2 };

// Keep in sync with the category CASE in the course_view built by scripts/import-courses.ts.
export function categorizeCourse(course: Pick<CourseInput, 'department' | 'course_type'>): CourseCategory {
  if (course.department === '普通體育') return '體育';
  if (course.department === '共同科') return '共同';
  if (course.course_type === '通') return '通識';
  if (course.course_type === '必') return '必修';
  return '選修';
}

/** The only definition of the course_ratings table, used by the generator and the importer. */
export function ratingsTableDdl(table: string, coursesTable: string): string {
  return `CREATE TABLE ${table} (
  serial_no    TEXT PRIMARY KEY REFERENCES ${coursesTable}(serial_no) ON DELETE CASCADE,
  difficulty   REAL NOT NULL CHECK (difficulty   BETWEEN 1.0 AND 5.0 AND difficulty   = round(difficulty, 1)),
  homework     REAL NOT NULL CHECK (homework     BETWEEN 1.0 AND 5.0 AND homework     = round(homework, 1)),
  exam_project REAL NOT NULL CHECK (exam_project BETWEEN 1.0 AND 5.0 AND exam_project = round(exam_project, 1)),
  gain         REAL NOT NULL CHECK (gain         BETWEEN 1.0 AND 5.0 AND gain         = round(gain, 1))
);`;
}

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rng: () => number, sigma: number): number {
  const positiveU1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(positiveU1)) * Math.cos(2 * Math.PI * u2) * sigma;
}

function clampAndRound(value: number): number {
  const clamped = Math.min(5.0, Math.max(1.0, value));
  return Math.round(clamped * 10) / 10;
}

export function isValidScore(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 1.0 &&
    value <= 5.0 &&
    Math.round(value * 10) / 10 === value
  );
}

function assertValidOverride(serialNo: string, override: RatingOverride): void {
  for (const axis of RATING_AXES) {
    const value = override[axis];
    if (value !== undefined && !isValidScore(value)) {
      throw new Error(`Invalid override score for ${serialNo}.${axis}: ${String(value)}`);
    }
  }
}

function validateOverrides(
  overrides: Readonly<Record<string, RatingOverride>>,
  validSerialNos: ReadonlySet<string>,
): void {
  for (const [serialNo, override] of Object.entries(overrides)) {
    if (!validSerialNos.has(serialNo)) {
      throw new Error(`Unknown serial_no in RATING_OVERRIDES: ${serialNo}`);
    }
    assertValidOverride(serialNo, override);
  }
}

function applyDelta(acc: Rating, delta: RatingDelta): void {
  for (const axis of RATING_AXES) {
    const d = delta[axis];
    if (d !== undefined) acc[axis] += d;
  }
}

// The clue tables score burden (higher = heavier); output flips these so 5 is always the best score.
const FLIPPED_AXES: ReadonlySet<RatingAxis> = new Set(['difficulty', 'homework', 'exam_project']);

function mockRating(course: CourseInput, override: RatingOverride | undefined): Rating {
  const raw: Rating = {
    difficulty: BASE_SCORE,
    homework: BASE_SCORE,
    exam_project: BASE_SCORE,
    gain: BASE_SCORE,
  };

  applyDelta(raw, CATEGORY_DELTAS[categorizeCourse(course)]);

  for (const group of KEYWORD_CLUE_GROUPS) {
    if (group.keywords.some((kw) => course.course_name.includes(kw))) {
      applyDelta(raw, group.delta);
    }
  }

  if (
    course.limit_count !== null &&
    course.limit_count > 0 &&
    course.enrolled_count !== null &&
    course.enrolled_count / course.limit_count >= POPULAR_FILL_RATIO
  ) {
    applyDelta(raw, POPULAR_DELTA);
  }

  const rng = mulberry32(fnv1a32(course.serial_no));
  for (const axis of RATING_AXES) {
    const noisy = clampAndRound(raw[axis] + gaussianNoise(rng, NOISE_SIGMA));
    const score = FLIPPED_AXES.has(axis) ? clampAndRound(6 - noisy) : noisy;
    raw[axis] = override?.[axis] ?? score;
  }
  return raw;
}

/**
 * Rates one semester's courses, one Rating per course in the same order.
 * Overrides are validated here, once, against that semester's serial_no.
 */
export function rateCourses(
  courses: readonly CourseInput[],
  overrides: Readonly<Record<string, RatingOverride>> = {},
): Rating[] {
  validateOverrides(overrides, new Set(courses.map((c) => c.serial_no)));
  return courses.map((course) => mockRating(course, overrides[course.serial_no]));
}

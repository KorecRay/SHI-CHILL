import { fnv1a32, mulberry32 } from '../ratings/ratings.ts';

export interface PreenrollInput {
  serial_no: string;
  limit_count: number;
  authorize_count: number;
  enrolled_count: number;
}

/** Chance that a full course hands back some seats, so popular courses still have something to fight over. */
export const RELEASE_CHANCE = 0.7;
export const RELEASE_MIN = 5;
export const RELEASE_MAX = 10;

export function parsePreenrollInput(row: Record<string, unknown>): PreenrollInput {
  const int = (field: string): number => {
    const v = row[field];
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number' && Number.isInteger(v)) return v;
    throw new Error(`Course ${String(row.serial_no)}: expected integer or null for ${field}`);
  };
  if (typeof row.serial_no !== 'string' || row.serial_no === '') throw new Error('Course row without serial_no');
  return {
    serial_no: row.serial_no,
    limit_count: int('limit_count'),
    authorize_count: int('authorize_count'),
    enrolled_count: int('enrolled_count'),
  };
}

/**
 * Seats already taken before the simulated rush. Authorization-code seats are never up for grabs, so they come off
 * enrolled_count first; a course that is still full then releases 5–10 seats with RELEASE_CHANCE, seeded by serial_no.
 * Always 0..limit_count.
 */
export function preEnroll(c: PreenrollInput): number {
  if (c.limit_count <= 0) return 0;
  const base = Math.max(0, Math.min(c.enrolled_count - c.authorize_count, c.limit_count));
  if (base < c.limit_count) return base;
  const rng = mulberry32(fnv1a32(c.serial_no));
  if (rng() >= RELEASE_CHANCE) return base;
  const released = RELEASE_MIN + Math.floor(rng() * (RELEASE_MAX - RELEASE_MIN + 1));
  return Math.max(0, c.limit_count - released);
}

/** The only definition of the course_preenroll table, used by the generator and the importer. */
export function preenrollTableDdl(table: string, coursesTable: string): string {
  return `CREATE TABLE ${table} (
  serial_no    TEXT PRIMARY KEY REFERENCES ${coursesTable}(serial_no) ON DELETE CASCADE,
  pre_enrolled INTEGER NOT NULL CHECK (pre_enrolled >= 0)
);`;
}

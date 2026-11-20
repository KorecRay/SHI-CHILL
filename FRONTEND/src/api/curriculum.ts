import {
  BUCKETS,
  type Bucket,
  type CreditRecord,
  type CurriculumMap,
  type CustomCourse,
  type MapCourse,
  type MapSection,
} from '../domain/creditMap';
import { parseCommonSlot } from '../domain/commonCredits';
import { ApiError, isRecord, request } from './client';

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const SECTIONS: readonly MapSection[] = ['dept_required', 'dept_elective', 'free_elective'];
const parseSection = (v: unknown): MapSection => SECTIONS.find((s) => s === v) ?? 'free_elective';
/** An unknown bucket counts as free elective rather than dropping the credits. */
export const parseBucket = (v: unknown): Bucket => BUCKETS.find((b) => b === v) ?? 'free';
const clampCredits = (v: unknown) => Math.min(20, num(v));

export function parseCurriculum(v: unknown): CurriculumMap {
  const r = isRecord(v) ? v : {};
  const req = isRecord(r.required) ? r.required : {};
  return {
    deptCode: str(r.deptCode),
    deptName: str(r.deptName),
    year: str(r.year),
    required: {
      common: num(req.common),
      deptRequired: num(req.deptRequired),
      deptElective: num(req.deptElective),
      free: num(req.free),
      total: num(req.total),
    },
    commonGroups: Array.isArray(r.commonGroups) ? r.commonGroups.map(str).filter(Boolean) : [],
    courses: (Array.isArray(r.courses) ? r.courses.filter(isRecord) : [])
      .map(
        (c): MapCourse => ({
          code: str(c.code),
          name: str(c.name),
          credits: num(c.credits),
          section: parseSection(c.section),
          groupPath: str(c.groupPath),
          groupName: str(c.groupName),
          remarks: str(c.remarks),
        }),
      )
      .filter((c) => c.code !== ''),
  };
}

export interface StoredCredits extends CreditRecord {
  version: number;
}

export function parseCredits(v: unknown): StoredCredits {
  const r = isRecord(v) ? v : {};
  const takenCodes = Array.isArray(r.takenCodes) ? [...new Set(r.takenCodes.map(str).filter(Boolean))] : [];
  const custom = (Array.isArray(r.custom) ? r.custom.filter(isRecord) : [])
    .map((c): CustomCourse => {
      const bucket = parseBucket(c.bucket);
      const slot = bucket === 'common' ? parseCommonSlot(c.slot) : undefined;
      return { id: str(c.id), name: str(c.name), credits: clampCredits(c.credits), bucket, ...(slot ? { slot } : {}) };
    })
    .filter((c) => c.id !== '' && c.name !== '');
  return { takenCodes, custom, version: num(r.version) };
}

/** null = this department has no curriculum map (HTTP 404). */
export async function getCurriculum(dept: string): Promise<CurriculumMap | null> {
  try {
    return parseCurriculum(await request('GET', '/api/curriculum', { query: { dept } }));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function getCredits(): Promise<StoredCredits> {
  return parseCredits(await request('GET', '/api/credits'));
}

export type PutCreditsResult = { ok: true; version: number } | { ok: false; current: StoredCredits };

/** Resolves `ok: false` with the server's newer record when `baseVersion` is stale (HTTP 409). */
export async function putCredits(record: CreditRecord, baseVersion: number): Promise<PutCreditsResult> {
  try {
    const data = await request('PUT', '/api/credits', { body: { takenCodes: record.takenCodes, custom: record.custom, baseVersion } });
    return { ok: true, version: isRecord(data) ? num(data.version) : 0 };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && isRecord(e.data)) return { ok: false, current: parseCredits(e.data.current) };
    throw e;
  }
}

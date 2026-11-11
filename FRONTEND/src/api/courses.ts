import type { Course } from '../domain/types';
import { isRecord, request } from './client';
import { parseCourse } from './parse';

export interface CourseQuery {
  semester: string;
  q?: string;
  dept?: string;
  day?: number;
  period?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}

export interface CoursePage {
  items: Course[];
  total: number;
  page: number;
  pageSize: number;
}

const parseCourses = (v: unknown): Course[] =>
  Array.isArray(v) ? v.map(parseCourse).filter((c): c is Course => c !== null) : [];

export async function searchCourses(query: CourseQuery): Promise<CoursePage> {
  const data = await request('GET', '/api/courses', { query: { ...query } });
  const r = isRecord(data) ? data : {};
  const items = parseCourses(r.items);
  return {
    items,
    total: Number(r.total) || 0,
    page: Number(r.page) || 1,
    pageSize: Number(r.pageSize) || items.length,
  };
}

export async function listDepts(semester: string): Promise<string[]> {
  const data = await request('GET', '/api/courses/depts', { query: { semester } });
  return Array.isArray(data) ? data.filter((d): d is string => typeof d === 'string') : [];
}

export async function getCoursesByIds(semester: string, ids: string[]): Promise<Course[]> {
  if (ids.length === 0) return [];
  return parseCourses(await request('GET', '/api/courses/by-ids', { query: { semester, ids: ids.join(',') } }));
}

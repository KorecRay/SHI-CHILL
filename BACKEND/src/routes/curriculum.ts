import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { courseTables, SEMESTERS } from '../semesters';

/** Every department uses this year's map; maps are assumed not to change between entry years. */
const MAP_YEAR = '115';
const NO_MAP = { error: '此系所目前沒有修課地圖' } as const;

interface MapRow {
    id: string;
    dept_code: string;
    dept_name: string;
    year: string;
    common_required_credits: number;
    dept_required_credits: number;
    dept_elective_credits: number;
    free_elective_credits: number;
    total_min_credits: number;
    structure_json: string;
}

interface CourseRow {
    course_code: string;
    course_name: string;
    credits: number | null;
    section: string;
    group_path: string;
    group_name: string;
    remarks: string | null;
}

function commonGroups(structureJson: string): string[] {
    try {
        const groups = JSON.parse(structureJson)?.common_required?.groups;
        return Array.isArray(groups) ? groups.filter((g): g is string => typeof g === 'string') : [];
    } catch {
        return [];
    }
}

export const curriculumRoutes = new Hono<AppEnv>().get('/', async (c) => {
    const dept = c.req.query('dept')?.trim();
    if (!dept) return c.json({ error: '缺少系所' }, 400);
    const db = c.env.COURSES_DB;

    // The course data is what ties a department name (the user's majorDept) to the map's dept_code.
    const coursesTable = courseTables(SEMESTERS[SEMESTERS.length - 1]!).courses;
    const code = await db
        .prepare(`SELECT dept_code FROM ${coursesTable} WHERE department = ? AND dept_code IS NOT NULL LIMIT 1`)
        .bind(dept)
        .first<{ dept_code: string }>();
    if (!code) return c.json(NO_MAP, 404);

    const map = await db
        .prepare('SELECT * FROM curriculum_maps WHERE dept_code = ? AND year = ?')
        .bind(code.dept_code, MAP_YEAR)
        .first<MapRow>();
    if (!map) return c.json(NO_MAP, 404);

    const { results } = await db
        .prepare(
            `SELECT course_code, course_name, credits, section, group_path, group_name, remarks
             FROM curriculum_courses WHERE map_id = ? ORDER BY id`,
        )
        .bind(map.id)
        .all<CourseRow>();

    return c.json({
        deptCode: map.dept_code,
        deptName: map.dept_name,
        year: map.year,
        required: {
            common: map.common_required_credits,
            deptRequired: map.dept_required_credits,
            deptElective: map.dept_elective_credits,
            free: map.free_elective_credits,
            total: map.total_min_credits,
        },
        commonGroups: commonGroups(map.structure_json),
        courses: results.map((r) => ({
            code: r.course_code,
            name: r.course_name,
            credits: r.credits ?? 0,
            section: r.section,
            groupPath: r.group_path,
            groupName: r.group_name,
            remarks: r.remarks ?? '',
        })),
    });
});

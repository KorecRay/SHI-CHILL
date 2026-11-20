export const SEMESTERS = ['115-1'] as const;
export type Semester = (typeof SEMESTERS)[number];

export function parseSemester(v: unknown): Semester | null {
    return SEMESTERS.find((s) => s === v) ?? null;
}

// Table names cannot be bound as SQL parameters, so they are only ever built from a whitelisted Semester.
export function courseTables(s: Semester) {
    const suffix = s.replace('-', '_');
    return {
        courses: `courses_${suffix}`,
        slots: `course_slots_${suffix}`,
        ratings: `course_ratings_${suffix}`,
        preenroll: `course_preenroll_${suffix}`,
        view: `course_view_${suffix}`,
    };
}

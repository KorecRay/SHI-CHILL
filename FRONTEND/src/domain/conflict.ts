import type { Course } from './types';

function overlaps(a: Course, b: Course): boolean {
    return a.timeSlots.some((slot) => b.timeSlots.some((s) => s.day === slot.day && s.period === slot.period));
}

export function checkConflict(newCourse: Course, scheduledCourses: Course[]): Course | null {
    return scheduledCourses.find((sc) => sc.id !== newCourse.id && overlaps(newCourse, sc)) ?? null;
}

export function findConflicts(newCourse: Course, scheduledCourses: Course[]): Course[] {
    return scheduledCourses.filter((sc) => sc.id !== newCourse.id && overlaps(newCourse, sc));
}

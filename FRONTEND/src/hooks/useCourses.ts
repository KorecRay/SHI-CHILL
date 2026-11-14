import { useMemo } from 'react';
import type { Course } from '../domain/types';
import { useCatalogStore } from '../stores/catalogStore';

export function useCourses(ids: string[]): Course[] {
    const byId = useCatalogStore((s) => s.courseById);
    return useMemo(() => ids.map((id) => byId[id]).filter((c): c is Course => c !== undefined), [ids, byId]);
}

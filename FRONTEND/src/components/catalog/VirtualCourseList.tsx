import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef } from 'react';
import { useCourses } from '../../hooks/useCourses';
import { useCatalogStore } from '../../stores/catalogStore';
import { CourseCard } from './CourseCard';

const ESTIMATE = 112;
const GAP = 10;

export function VirtualCourseList() {
  const resultIds = useCatalogStore((s) => s.resultIds);
  const loading = useCatalogStore((s) => s.loading);
  const error = useCatalogStore((s) => s.error);
  const hasMore = useCatalogStore((s) => s.resultIds.length < s.total);
  const loadMore = useCatalogStore((s) => s.loadMore);
  const courses = useCourses(resultIds);
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: courses.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATE + GAP,
    overscan: 6,
    getItemKey: (i) => courses[i]?.id ?? i,
  });

  const items = virtualizer.getVirtualItems();
  const lastIndex = items[items.length - 1]?.index ?? -1;

  useEffect(() => {
    if (hasMore && lastIndex >= courses.length - 6) void loadMore();
  }, [hasMore, lastIndex, courses.length, loadMore]);

  return (
    <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" data-testid="course-list">
      {error && <div className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-500">{error}</div>}
      {!error && courses.length === 0 && !loading && (
        <div className="py-12 text-center text-sm text-slate-600 dark:text-slate-400">沒有符合條件的課程</div>
      )}
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {items.map((v) => {
          const course = courses[v.index];
          if (!course) return null;
          return (
            <div
              key={v.key}
              data-index={v.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full pb-2.5"
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <CourseCard course={course} />
            </div>
          );
        })}
      </div>
      {loading && <div className="py-3 text-center text-xs text-slate-600 dark:text-slate-400">載入中…</div>}
    </div>
  );
}

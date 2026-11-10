import { useMemo } from 'react';
import { computeCredits } from '../../domain/credits';
import { useCourses } from '../../hooks/useCourses';
import { useScheduleStore } from '../../stores/scheduleStore';
import { GlassPanel } from '../ui/GlassPanel';
import { ActionsSection } from './ActionsSection';
import { CategoryBreakdown } from './CategoryBreakdown';
import { MajorSelectorCard } from './MajorSelectorCard';
import { TotalCreditsCard } from './TotalCreditsCard';

export function Inspector() {
  const scheduledIds = useScheduleStore((s) => s.scheduledIds);
  const holdingCount = useScheduleStore((s) => s.holdingIds.length);
  const majorDept = useScheduleStore((s) => s.majorDept);
  const scheduled = useCourses(scheduledIds);
  const summary = useMemo(() => computeCredits(scheduled, majorDept), [scheduled, majorDept]);

  return (
    <GlassPanel className="flex min-h-0 w-full flex-col gap-3 overflow-y-auto rounded-3xl !bg-white/60 p-4 !backdrop-blur-2xl dark:!bg-neutral-900/60">
      <h2 className="text-lg font-semibold tracking-tight">課表統計</h2>
      <MajorSelectorCard />
      <TotalCreditsCard total={summary.total} courseCount={scheduled.length} holdingCount={holdingCount} />
      <CategoryBreakdown summary={summary} />
      <div className="mt-auto pt-2">
        <ActionsSection />
      </div>
    </GlassPanel>
  );
}

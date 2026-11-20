import { useMemo } from 'react';
import { collectAlerts } from '../../domain/alerts';
import { computeCommute } from '../../domain/commute';
import { computeCredits } from '../../domain/credits';
import { computeStress } from '../../domain/stress';
import { useCourses } from '../../hooks/useCourses';
import { useScheduleStore } from '../../stores/scheduleStore';
import { GlassPanel } from '../ui/GlassPanel';
import { ActionsSection } from './ActionsSection';
import { AlertPanel } from './AlertPanel';
import { CommuteCard } from './CommuteCard';
import { CreditsCard } from './CreditsCard';
import { MajorSelectorCard } from './MajorSelectorCard';
import { StressCard } from './StressCard';

export function Inspector() {
  const scheduledIds = useScheduleStore((s) => s.scheduledIds);
  const holdingCount = useScheduleStore((s) => s.holdingIds.length);
  const majorDept = useScheduleStore((s) => s.majorDept);
  const scheduled = useCourses(scheduledIds);
  const summary = useMemo(() => computeCredits(scheduled, majorDept), [scheduled, majorDept]);
  const stress = useMemo(() => computeStress({ courses: scheduled, totalCredits: summary.total }), [scheduled, summary.total]);
  const commute = useMemo(() => computeCommute(scheduled), [scheduled]);
  const alerts = useMemo(
    () => collectAlerts({ courses: scheduled, totalCredits: summary.total, holdingCount, majorDept }),
    [scheduled, summary.total, holdingCount, majorDept],
  );

  return (
    <GlassPanel className="flex min-h-0 w-full flex-col gap-2.5 overflow-y-auto rounded-3xl !bg-white/60 p-4 !backdrop-blur-2xl dark:!bg-neutral-900/60">
      <h2 className="text-lg font-semibold tracking-tight">課表統計</h2>
      <MajorSelectorCard />
      <CreditsCard summary={summary} courseCount={scheduled.length} holdingCount={holdingCount} />
      <StressCard stress={stress} />
      <CommuteCard commute={commute} />
      <AlertPanel alerts={alerts} />
      <div className="mt-auto pt-1">
        <ActionsSection />
      </div>
    </GlassPanel>
  );
}

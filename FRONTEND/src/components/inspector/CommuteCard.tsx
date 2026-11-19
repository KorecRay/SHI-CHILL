import { COMMUTE_TIERS, transitionLabel, type CommuteResult } from '../../domain/commute';
import { InspectorCard, MUTED } from './InspectorCard';
import { ScoreGauge } from './ScoreGauge';

export function CommuteCard({ commute }: { commute: CommuteResult | null }) {
  return (
    <InspectorCard
      title="跑班距離"
      aside={commute && commute.unresolved > 0 && <span className={`text-[11px] ${MUTED}`}>{commute.unresolved} 段無法判定</span>}
      label="跑班距離"
      testId="commute-card"
    >
      {commute ? (
        <>
          <ScoreGauge
            score={commute.score}
            tiers={COMMUTE_TIERS}
            factors={commute.factors}
            caption={`每週總距離 ${commute.totalMeters.toLocaleString('zh-TW')} m`}
            scoreTestId="commute-score"
          />
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" data-testid="commute-worst">
            <span className={MUTED}>最趕：</span>
            <span className="font-medium">{transitionLabel(commute.worst)}</span>
            {commute.worst.crossCampus && (
              <span className="rounded-full bg-rose-500/10 px-1.5 py-px text-[11px] font-medium text-rose-700 dark:text-rose-300">需搭車</span>
            )}
          </p>
        </>
      ) : (
        <p className={`mt-1 text-sm ${MUTED}`}>同一天排兩門以上的課後計算</p>
      )}
    </InspectorCard>
  );
}

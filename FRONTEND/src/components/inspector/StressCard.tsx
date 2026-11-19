import { STRESS_TIERS, type StressResult } from '../../domain/stress';
import { InspectorCard, MUTED } from './InspectorCard';
import { ScoreGauge } from './ScoreGauge';

const SWEET_SPOT = `${STRESS_TIERS[0]!.below}–${STRESS_TIERS[1]!.below}`;

export function StressCard({ stress }: { stress: StressResult | null }) {
    return (
        <InspectorCard
            title="課程壓力"
            aside={stress && stress.unrated > 0 && <span className={`text-[11px] ${MUTED}`}>{stress.unrated} 門無評分</span>}
            label="課程壓力"
            testId="stress-card"
        >
            {stress ? (
                <ScoreGauge
                    score={stress.score}
                    tiers={STRESS_TIERS}
                    factors={stress.factors}
                    caption={`${SWEET_SPOT} 最剛好`}
                    scoreTestId="stress-score"
                />
            ) : (
                <p className={`mt-1 text-sm ${MUTED}`}>排入課程後計算</p>
            )}
        </InspectorCard>
    );
}

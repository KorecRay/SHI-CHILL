import { STRESS_TIERS, stressTier, type StressResult, type StressTone } from '../../domain/stress';
import { InspectorCard, MUTED } from './InspectorCard';

const TONE: Record<StressTone, { text: string; bar: string }> = {
  green: { text: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  teal: { text: 'text-teal-600 dark:text-teal-400', bar: 'bg-teal-500' },
  blue: { text: 'text-blue-600 dark:text-blue-400', bar: 'bg-blue-500' },
  amber: { text: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
  red: { text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500' },
};

const SEGMENTS = STRESS_TIERS.map((t, i) => ({ tone: t.tone, span: t.max - (STRESS_TIERS[i - 1]?.max ?? 0) }));

export function StressCard({ stress }: { stress: StressResult | null }) {
  const tone = stress ? TONE[stress.tier.tone] : null;
  return (
    <InspectorCard
      title={
        <>
          課程壓力 <span className="text-slate-500 dark:text-neutral-500">· 越低越好</span>
        </>
      }
      aside={stress && stress.unrated > 0 && <span className={`text-[11px] ${MUTED}`}>{stress.unrated} 門無評分</span>}
      label="課程壓力"
      testId="stress-card"
    >
      {stress && tone ? (
        <>
          <div className="mt-1 flex items-center gap-3">
            <span data-testid="stress-score" className={`text-4xl font-semibold leading-none tracking-tight tabular-nums ${tone.text}`}>
              {stress.score}
            </span>
            <div>
              <div className={`text-sm font-semibold ${tone.text}`}>{stress.tier.slogan}</div>
              <div className={`text-[11px] ${MUTED}`}>0 輕鬆 → 100 爆肝</div>
            </div>
          </div>
          <div className="relative mt-3 pb-2">
            <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
              {SEGMENTS.map((s) => (
                <div key={s.tone} className={`${TONE[s.tone].bar} opacity-80`} style={{ flexGrow: s.span }} />
              ))}
            </div>
            <div
              className="absolute top-2.5 h-0 w-0 -translate-x-1/2 border-x-[5px] border-b-[6px] border-x-transparent border-b-slate-800 transition-all duration-500 dark:border-b-neutral-100"
              style={{ left: `${stress.score}%` }}
            />
          </div>
          <div className="mt-2 space-y-1.5">
            {stress.factors.map((f) => (
              <div key={f.key} className="flex items-center gap-2 text-xs">
                <span className={`w-16 shrink-0 ${MUTED}`}>{f.label}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                  <div className={`h-full rounded-full transition-all duration-500 ${TONE[stressTier(f.score).tone].bar}`} style={{ width: `${f.score}%` }} />
                </div>
                <span className="w-6 shrink-0 text-right font-medium tabular-nums">{f.score}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className={`mt-1 text-sm ${MUTED}`}>排入課程後計算</p>
      )}
    </InspectorCard>
  );
}

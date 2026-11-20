import type { StressTier, StressTone } from '../../domain/stress';
import { MUTED } from './InspectorCard';

export const TONE: Record<StressTone, { text: string; bar: string }> = {
    blue: { text: 'text-sky-600 dark:text-sky-400', bar: 'bg-sky-500' },
    green: { text: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
    amber: { text: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
    red: { text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500' },
};

const tierOf = (tiers: StressTier[], score: number) => tiers.find((t) => score < t.below) ?? tiers[tiers.length - 1]!;

interface Props {
    score: number;
    /** Lowest first, as in STRESS_TIERS; sets the segments and every bar's colour. */
    tiers: StressTier[];
    factors: { key: string; label: string; score: number }[];
    caption?: string;
    scoreTestId?: string;
}

/** Big score with its slogan, a tier-coloured 0–100 track with a marker, and one bar per factor. */
export function ScoreGauge({ score, tiers, factors, caption, scoreTestId }: Props) {
    const tier = tierOf(tiers, score);
    const tone = TONE[tier.tone];
    const segments = tiers.map((t, i) => ({ tone: t.tone, span: Math.min(t.below, 100) - (tiers[i - 1]?.below ?? 0) }));
    return (
        <>
            <div className="mt-1 flex items-center gap-3">
                <span data-testid={scoreTestId} className={`text-4xl font-semibold leading-none tracking-tight tabular-nums ${tone.text}`}>
                    {score}
                </span>
                <div>
                    <div className={`text-sm font-semibold ${tone.text}`}>{tier.slogan}</div>
                    {caption && <div className={`text-[11px] ${MUTED}`}>{caption}</div>}
                </div>
            </div>
            <div className="relative mt-3 pb-2">
                <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
                    {segments.map((s) => (
                        <div key={s.tone} className={`${TONE[s.tone].bar} opacity-80`} style={{ flexGrow: s.span }} />
                    ))}
                </div>
                <div
                    className="absolute top-2.5 h-0 w-0 -translate-x-1/2 border-x-[5px] border-b-[6px] border-x-transparent border-b-slate-800 transition-all duration-500 dark:border-b-neutral-100"
                    style={{ left: `${score}%` }}
                />
            </div>
            <div className="mt-2 space-y-1.5">
                {factors.map((f) => (
                    <div key={f.key} className="flex items-center gap-2 text-xs">
                        <span className={`w-16 shrink-0 ${MUTED}`}>{f.label}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                            <div className={`h-full rounded-full transition-all duration-500 ${TONE[tierOf(tiers, f.score).tone].bar}`} style={{ width: `${f.score}%` }} />
                        </div>
                        <span className="w-6 shrink-0 text-right font-medium tabular-nums">{f.score}</span>
                    </div>
                ))}
            </div>
        </>
    );
}

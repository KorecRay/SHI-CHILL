import { CREDIT_MAX, CREDIT_MIN, creditLoad, type CreditLoad } from '../../domain/credits';
import { InfoIcon } from '../ui/icons';

const LOAD_VIEW: Record<CreditLoad, { card: string; note: string; warn: boolean }> = {
    under: {
        card: 'from-amber-500 to-orange-600 shadow-amber-500/20',
        note: `低修：少於 ${CREDIT_MIN} 學分`,
        warn: true,
    },
    normal: {
        card: 'from-blue-500 to-indigo-600 shadow-blue-500/20',
        note: `學分正常（${CREDIT_MIN}–${CREDIT_MAX}）`,
        warn: false,
    },
    over: {
        card: 'from-rose-500 to-red-600 shadow-rose-500/20',
        note: `超修：高於 ${CREDIT_MAX} 學分`,
        warn: true,
    },
};

const MIN_MARK = (CREDIT_MIN / CREDIT_MAX) * 100;

interface Props {
    total: number;
    courseCount: number;
    holdingCount: number;
}

export function TotalCreditsCard({ total, courseCount, holdingCount }: Props) {
    const load = creditLoad(total);
    const view = LOAD_VIEW[load];
    const pct = Math.min(100, (total / CREDIT_MAX) * 100);
    return (
        <div
            data-testid="credit-card"
            data-load={load}
            className={`rounded-3xl bg-gradient-to-br p-5 text-white shadow-lg transition-colors duration-500 ${view.card}`}
        >
            <div className="text-sm text-white/80">本學期總學分</div>
            <div data-testid="total-credits" className="mt-1 text-3xl font-bold tracking-tight tabular-nums">
                {total}
            </div>
            <div className="relative mt-3 h-1.5 rounded-full bg-white/25">
                <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${pct}%` }} />
                <div
                    className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-white/70"
                    style={{ left: `${MIN_MARK}%` }}
                    title={`${CREDIT_MIN} 學分`}
                />
            </div>
            <div
                role={view.warn ? 'alert' : undefined}
                className={`mt-2.5 flex items-center gap-1.5 text-xs tabular-nums ${view.warn ? 'font-semibold text-white' : 'text-white/80'}`}
            >
                {view.warn && <InfoIcon />}
                {view.note}
            </div>
            <div className="mt-1 text-xs text-white/70 tabular-nums">
                已排 {courseCount} 門 · 暫存 {holdingCount} 門
            </div>
        </div>
    );
}

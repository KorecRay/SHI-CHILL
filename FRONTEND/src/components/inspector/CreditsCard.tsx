import { CATEGORIES } from '../../domain/categories';
import { CREDIT_MAX, CREDIT_MIN, creditLoad, type CreditLoad, type CreditSummary } from '../../domain/credits';
import { CREDIT_CATEGORIES } from '../../domain/types';
import { useUiStore } from '../../stores/uiStore';
import { InspectorCard, MUTED } from './InspectorCard';

const LOAD_VIEW: Record<CreditLoad, { chip: string; bar: string; note: string; warn: boolean }> = {
  under: {
    chip: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-500',
    note: `低修 · 少於 ${CREDIT_MIN}`,
    warn: true,
  },
  normal: {
    chip: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    bar: 'bg-blue-500',
    note: '學分正常',
    warn: false,
  },
  over: {
    chip: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    bar: 'bg-rose-500',
    note: `超修 · 高於 ${CREDIT_MAX}`,
    warn: true,
  },
};

const MIN_MARK = (CREDIT_MIN / CREDIT_MAX) * 100;

interface Props {
  summary: CreditSummary;
  courseCount: number;
  holdingCount: number;
}

export function CreditsCard({ summary, courseCount, holdingCount }: Props) {
  const filter = useUiStore((s) => s.categoryFilter);
  const setFilter = useUiStore((s) => s.setCategoryFilter);
  const load = creditLoad(summary.total);
  const view = LOAD_VIEW[load];
  const pct = Math.min(100, (summary.total / CREDIT_MAX) * 100);

  return (
    <InspectorCard
      title="學分"
      testId="credit-card"
      aside={
        <span role={view.warn ? 'alert' : undefined} className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${view.chip}`}>
          {view.note}
        </span>
      }
    >
      <div data-load={load} className="mt-1 flex items-baseline gap-2">
        <span data-testid="total-credits" className="text-3xl font-semibold tracking-tight tabular-nums">
          {summary.total}
        </span>
        <span className={`text-xs tabular-nums ${MUTED}`}>
          / {CREDIT_MIN}–{CREDIT_MAX} · 已排 {courseCount} 門 · 暫存 {holdingCount}
        </span>
      </div>
      <div className="relative mb-3 mt-2 h-1.5 rounded-full bg-slate-900/[0.10] dark:bg-white/10">
        <div className={`h-full rounded-full transition-all duration-500 ${view.bar}`} style={{ width: `${pct}%` }} />
        <div
          className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-slate-500 dark:bg-neutral-500"
          style={{ left: `${MIN_MARK}%` }}
          title={`${CREDIT_MIN} 學分`}
        />
      </div>
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-900/[0.10] bg-slate-900/[0.10] dark:border-white/[0.08] dark:bg-white/[0.08]">
        {CREDIT_CATEGORIES.map((c) => {
          const style = CATEGORIES[c];
          const active = filter === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(active ? null : c)}
              aria-pressed={active}
              data-testid={`stat-${c}`}
              className={`px-2.5 py-2 text-left transition active:scale-[0.97] ${
                active ? 'bg-blue-50 dark:bg-blue-500/15' : 'bg-white hover:bg-slate-50 dark:bg-neutral-800 dark:hover:bg-neutral-700/60'
              }`}
            >
              <div className={`flex items-center gap-1 text-[11px] ${MUTED}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${style.statDot}`} />
                {c}
              </div>
              <div className={`text-lg font-semibold leading-tight tracking-tight tabular-nums ${style.stat}`}>
                {summary.byCategory[c]}
              </div>
            </button>
          );
        })}
      </div>
    </InspectorCard>
  );
}

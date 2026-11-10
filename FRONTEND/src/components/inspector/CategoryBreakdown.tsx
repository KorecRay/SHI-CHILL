import { CATEGORIES } from '../../domain/categories';
import type { CreditSummary } from '../../domain/credits';
import { CREDIT_CATEGORIES } from '../../domain/types';
import { useCatalogStore } from '../../stores/catalogStore';
import { useUiStore } from '../../stores/uiStore';
import { ChevronRightIcon } from '../ui/icons';

export function CategoryBreakdown({ summary }: { summary: CreditSummary }) {
  const filter = useUiStore((s) => s.categoryFilter);
  const setFilter = useUiStore((s) => s.setCategoryFilter);
  const setCatalogFilters = useCatalogStore((s) => s.setFilters);

  return (
    <div className="grid grid-cols-3 gap-2">
      {CREDIT_CATEGORIES.map((c) => {
        const style = CATEGORIES[c];
        const active = filter === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => {
              setFilter(active ? null : c);
              if (style.drillType) setCatalogFilters({ type: style.drillType });
            }}
            data-testid={`stat-${c}`}
            className={`rounded-2xl border bg-white/70 p-3 text-left transition active:scale-[0.97] dark:bg-neutral-800/60 ${
              active ? 'border-blue-500/50 ring-2 ring-blue-500/20' : 'border-black/[0.03] dark:border-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
              <span className="flex items-center gap-1">
                <span className={`h-1.5 w-1.5 rounded-full ${style.statDot}`} />
                {c}
              </span>
              {style.drillType && <ChevronRightIcon />}
            </div>
            <div className={`mt-1 text-xl font-semibold tracking-tight tabular-nums ${style.stat}`}>
              {summary.byCategory[c]}
            </div>
          </button>
        );
      })}
    </div>
  );
}

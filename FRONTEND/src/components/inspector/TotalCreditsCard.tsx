export const CREDIT_TARGET = 25;

interface Props {
  total: number;
  courseCount: number;
  holdingCount: number;
}

export function TotalCreditsCard({ total, courseCount, holdingCount }: Props) {
  const pct = Math.min(100, (total / CREDIT_TARGET) * 100);
  return (
    <div className="rounded-3xl bg-gradient-to-br from-blue-500 to-indigo-600 p-5 text-white shadow-lg shadow-blue-500/20">
      <div className="text-sm text-white/80">本學期總學分</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span data-testid="total-credits" className="text-3xl font-bold tracking-tight tabular-nums">
          {total}
        </span>
        <span className="text-sm text-white/70 tabular-nums">/ {CREDIT_TARGET} 目標</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/25">
        <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 text-xs text-white/70 tabular-nums">
        已排 {courseCount} 門 · 暫存 {holdingCount} 門
      </div>
    </div>
  );
}

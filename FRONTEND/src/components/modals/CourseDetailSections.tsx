import type { ReactNode } from 'react';
import { slotBlocks } from '../../domain/format';
import { dayLabel } from '../../domain/periods';
import { RATING_AXES, formatScore, scorePercent } from '../../domain/ratings';
import type { Course, CourseRating } from '../../domain/types';
import { ClockIcon, InfoIcon, MapPinIcon } from '../ui/icons';

const surface = 'rounded-2xl bg-black/[0.03] dark:bg-white/[0.05]';
const muted = 'text-slate-600 dark:text-neutral-400';

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className={`text-xs font-semibold tracking-wide ${muted}`}>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function KeyFacts({ course, deptCode }: { course: Course; deptCode?: string }) {
  const facts = [
    { label: '學分', value: <span className="text-2xl font-semibold tabular-nums">{course.credits}</span> },
    { label: '授課教師', value: course.teacher || '未定' },
    { label: '開課系所', value: course.dept || '—', sub: deptCode },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {facts.map((f) => (
        <div key={f.label} className={`${surface} flex min-w-0 flex-col justify-between gap-1 px-3 py-2.5`}>
          <div className={`text-[11px] ${muted}`}>{f.label}</div>
          <div className="min-w-0 break-words text-sm font-medium leading-snug">{f.value}</div>
          {f.sub && <div className={`text-[11px] tabular-nums ${muted}`}>{f.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function Schedule({ course }: { course: Course }) {
  const blocks = slotBlocks(course);
  if (blocks.length === 0) return <p className={`${surface} px-3 py-3 text-sm ${muted}`}>時間未定</p>;
  return (
    <ul className="space-y-2">
      {blocks.map((b) => (
        <li key={`${b.day}-${b.first}-${b.location}`} className={`${surface} flex items-center gap-3 p-2.5`}>
          <div className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-sm font-semibold text-blue-600 dark:text-blue-400">
            週{dayLabel(b.day)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">
              第 {b.first === b.last ? b.first : `${b.first}–${b.last}`} 節
              <span className={`ml-2 inline-flex items-center gap-1 text-xs font-normal tabular-nums ${muted}`}>
                <ClockIcon className="text-[13px]" />
                {b.start}–{b.end}
              </span>
            </div>
            <div className={`mt-0.5 flex items-center gap-1 text-xs ${muted}`}>
              <MapPinIcon className="shrink-0 text-[13px]" />
              <span className="truncate">
                {b.location || '地點未定'}
                {b.buildingName ? ` · ${b.buildingName} ${b.floorText ?? ''}`.trimEnd() : ''}
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Live seat count: `null` before the first answer arrives, `'unavailable'` when the server could not give one. */
export type SeatView = { kind: 'fcfs'; taken: number; capacity: number } | { kind: 'lottery'; entries: number; capacity: number } | 'unavailable' | null;

/** `limit` (the catalogue's 限修人數) only fills the capacity before the first live answer. */
export function Enrollment({ seats, limit, authCodes }: { seats: SeatView; limit?: number; authCodes?: number }) {
  if (seats === 'unavailable') {
    return <div className={`${surface} px-3 py-3 text-sm ${muted}`}>名額暫時無法取得</div>;
  }
  const authLine = authCodes !== undefined && <div className={`mt-2 text-xs tabular-nums ${muted}`}>授權碼 {authCodes} 個</div>;
  if (seats?.kind === 'lottery') {
    // A live capacity of 0 means the endpoint had none; the catalogue limit is the better answer then.
    const cap = seats.capacity > 0 ? seats.capacity : limit;
    const over = cap !== undefined && seats.entries > cap;
    return (
      <div className={`${surface} px-3 py-3`}>
        <div className="flex items-baseline justify-between gap-2">
          <div className="tabular-nums">
            <span className={`text-sm ${muted}`}>已登記 </span>
            <span className="text-xl font-semibold">{seats.entries}</span>
            <span className={`text-sm ${muted}`}> / 限修 {cap ?? '—'} 人</span>
          </div>
          <span className={`text-xs ${over ? 'font-medium text-amber-600 dark:text-amber-400' : muted}`}>
            抽籤{over ? ` · 超額 ${seats.entries - cap} 人` : ''}
          </span>
        </div>
        {cap !== undefined && cap > 0 && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
            <div className={`h-full rounded-full ${over ? 'bg-amber-500' : 'bg-sky-500'}`} style={{ width: `${Math.min(100, (seats.entries / cap) * 100)}%` }} />
          </div>
        )}
        {authLine}
      </div>
    );
  }
  const taken = seats?.taken;
  const capacity = seats ? seats.capacity : limit;
  const pct = taken !== undefined && capacity ? Math.min(100, (taken / capacity) * 100) : 0;
  const full = taken !== undefined && capacity !== undefined && taken >= capacity;
  return (
    <div className={`${surface} px-3 py-3`}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="tabular-nums">
          <span className="text-xl font-semibold">{taken ?? '—'}</span>
          <span className={`text-sm ${muted}`}> / {capacity ?? '—'} 人</span>
        </div>
        {taken !== undefined && capacity !== undefined && (
          <span className={`text-xs ${full ? 'font-medium text-amber-600 dark:text-amber-400' : muted}`}>
            {full ? '已額滿' : `剩 ${capacity - taken} 名額`}
          </span>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
        <div className={`h-full rounded-full ${full ? 'bg-amber-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
      </div>
      {authLine}
    </div>
  );
}

export function Notes({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5 text-sm">
      {items.map((n, i) => (
        <li key={i} className="flex gap-2 leading-snug">
          <InfoIcon className="mt-0.5 shrink-0 text-[14px] text-amber-600 dark:text-amber-400" />
          <span className="min-w-0 break-words">{n}</span>
        </li>
      ))}
    </ul>
  );
}

export function FactGrid({ entries }: { entries: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {entries.map(([k, v]) => (
        <div key={k} className={`${surface} min-w-0 px-3 py-2`}>
          <dt className={`text-[11px] ${muted}`}>{k}</dt>
          <dd className="break-words text-sm tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RatingBars({ rating }: { rating: CourseRating }) {
  return (
    <div className={`${surface} space-y-2.5 px-3 py-3`}>
      {RATING_AXES.map(({ key, label }) => (
        <div key={key} className="flex items-center gap-3 text-sm">
          <span className={`w-16 shrink-0 ${muted}`}>{label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/10">
            <div className="h-full rounded-full bg-blue-500" style={{ width: `${scorePercent(rating[key])}%` }} />
          </div>
          <span className="w-8 shrink-0 text-right font-medium tabular-nums">{formatScore(rating[key])}</span>
        </div>
      ))}
      <p className={`pt-0.5 text-[11px] ${muted}`}>5 分為最佳 · 模擬資料，僅供參考</p>
    </div>
  );
}

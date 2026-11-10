import { useEffect, useState } from 'react';
import { DAYS } from '../../domain/periods';
import type { Day } from '../../domain/types';
import { useCatalogStore } from '../../stores/catalogStore';
import { ChevronDownIcon, SearchIcon, XIcon } from '../ui/icons';
import { SegmentedControl } from '../ui/SegmentedControl';

const DAY_OPTIONS = [{ key: '', label: '全部' }, ...DAYS.map((d) => ({ key: String(d.id), label: d.label }))];
const TYPE_OPTIONS = [
  { key: '', label: '全部' },
  { key: '必修', label: '必修' },
  { key: '選修', label: '選修' },
  { key: '通識', label: '通識' },
  { key: '共同', label: '共同' },
  { key: '體育', label: '體育' },
];

const SELECT =
  'w-full cursor-pointer rounded-xl bg-black/[0.04] px-3 py-2 pr-8 text-sm outline-none focus:ring-2 focus:ring-blue-500/30 dark:bg-white/[0.08]';

export function SearchFilterBar() {
  const filters = useCatalogStore((s) => s.filters);
  const depts = useCatalogStore((s) => s.depts);
  const total = useCatalogStore((s) => s.total);
  const setFilters = useCatalogStore((s) => s.setFilters);
  const [text, setText] = useState(filters.q);

  useEffect(() => {
    if (text === filters.q) return;
    const t = setTimeout(() => setFilters({ q: text }), 250);
    return () => clearTimeout(t);
  }, [text, filters.q, setFilters]);

  return (
    <div className="space-y-2.5 px-4 pb-3">
      <label className="flex items-center gap-2 rounded-xl bg-black/[0.04] px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500/30 dark:bg-white/[0.08]">
        <SearchIcon className="shrink-0 text-slate-400" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="搜尋課名、教師、課號"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
        {text && (
          <button type="button" aria-label="清除搜尋" onClick={() => setText('')} className="text-slate-400">
            <XIcon />
          </button>
        )}
      </label>
      <div className="relative">
        <select
          aria-label="系所"
          className={SELECT}
          value={filters.dept}
          onChange={(e) => setFilters({ dept: e.target.value })}
        >
          <option value="" className="bg-white text-slate-900 dark:bg-neutral-800 dark:text-neutral-100">
            全部系所
          </option>
          {depts.map((d) => (
            <option key={d} value={d} className="bg-white text-slate-900 dark:bg-neutral-800 dark:text-neutral-100">
              {d}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
      </div>
      <div className="space-y-1">
        <div className="px-1 text-[11px] text-slate-400">星期</div>
        <SegmentedControl
          ariaLabel="星期"
          options={DAY_OPTIONS}
          value={filters.day === null ? '' : String(filters.day)}
          onChange={(k) => setFilters({ day: k === '' ? null : (Number(k) as Day) })}
        />
      </div>
      <div className="space-y-1">
        <div className="px-1 text-[11px] text-slate-400">課程分類</div>
        <SegmentedControl
          ariaLabel="課程分類"
          options={TYPE_OPTIONS}
          value={filters.type}
          onChange={(type) => setFilters({ type })}
        />
      </div>
      <div className="px-1 text-xs tabular-nums text-slate-400">共 {total} 門課</div>
    </div>
  );
}

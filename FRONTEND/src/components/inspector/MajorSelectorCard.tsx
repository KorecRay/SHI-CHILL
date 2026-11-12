import { useScheduleStore } from '../../stores/scheduleStore';
import { useCatalogStore } from '../../stores/catalogStore';
import { ChevronDownIcon } from '../ui/icons';

export function MajorSelectorCard() {
  const majorDept = useScheduleStore((s) => s.majorDept);
  const setMajorDept = useScheduleStore((s) => s.setMajorDept);
  const depts = useCatalogStore((s) => s.depts);
  const options = depts.includes(majorDept) ? depts : [majorDept, ...depts];

  return (
    <div className="rounded-2xl border border-black/[0.04] bg-black/[0.02] p-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
      <label className="block">
        <span className="text-xs text-slate-700 dark:text-neutral-400">主修系所</span>
        <span className="relative mt-1 flex items-center">
          <select
            value={majorDept}
            onChange={(e) => setMajorDept(e.target.value)}
            className="w-full cursor-pointer rounded-xl bg-transparent py-1 pr-6 text-sm font-medium text-blue-600 outline-none dark:text-blue-400"
          >
            {options.map((d) => (
              <option key={d} value={d} className="bg-white text-slate-900 dark:bg-neutral-800 dark:text-neutral-100">
                {d}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-0 text-slate-600 dark:text-slate-400" />
        </span>
      </label>
    </div>
  );
}

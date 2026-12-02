import { useScheduleStore } from '../../stores/scheduleStore';
import { useCatalogStore } from '../../stores/catalogStore';
import { ChevronDownIcon } from '../ui/icons';
import { MUTED } from './InspectorCard';

const CARD = 'rounded-2xl border border-slate-900/[0.12] bg-slate-50/90 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-neutral-800/60 dark:shadow-none';

export function MajorSelectorCard() {
    const majorDept = useScheduleStore((s) => s.majorDept);
    const locked = useScheduleStore((s) => s.lockedMajorDept !== null);
    const setMajorDept = useScheduleStore((s) => s.setMajorDept);
    const depts = useCatalogStore((s) => s.depts);
    const options = depts.includes(majorDept) ? depts : [majorDept, ...depts];

    if (locked) {
        // Signed in: the registered major is what enrolment uses, so it is shown, not chosen.
        return (
            <div data-testid="major-dept" className={CARD}>
                <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-xs ${MUTED}`}>主修系所</span>
                    <span className={`text-[11px] ${MUTED}`}>依註冊資料</span>
                </div>
                <div className="mt-1 py-1 text-sm font-medium">{majorDept}</div>
            </div>
        );
    }

    return (
        <div data-testid="major-dept" className={CARD}>
            <label className="block">
                <span className={`text-xs ${MUTED}`}>主修系所</span>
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

import { SEMESTERS } from '../../data/semesters';
import { useScheduleStore } from '../../stores/scheduleStore';

export function SemesterSelector() {
    const semester = useScheduleStore((s) => s.semester);
    const setSemester = useScheduleStore((s) => s.setSemester);
    return (
        <label className="flex items-center gap-1 rounded-lg bg-black/5 px-2.5 py-1 text-sm font-medium tabular-nums dark:bg-white/10">
            <span className="sr-only">學期</span>
            <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="cursor-pointer bg-transparent pr-1 outline-none"
            >
                {SEMESTERS.map((s) => (
                    <option key={s} value={s} className="bg-white text-slate-900 dark:bg-neutral-800 dark:text-neutral-100">
                        {s} 學期
                    </option>
                ))}
            </select>
        </label>
    );
}

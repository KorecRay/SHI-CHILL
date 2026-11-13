import type { AlertLevel, ScheduleAlert } from '../../domain/alerts';
import { InspectorCard, MUTED } from './InspectorCard';

const LEVEL: Record<AlertLevel, { text: string; dot: string; label: string }> = {
  warning: { text: 'text-rose-600 dark:text-rose-400', dot: 'bg-rose-500', label: '警告' },
  caution: { text: 'text-amber-700 dark:text-amber-300', dot: 'bg-amber-500', label: '注意' },
  advisory: { text: 'text-sky-700 dark:text-sky-300', dot: 'bg-sky-500', label: '提示' },
};

// Each row is about 1.5rem; cap the list at five rows and scroll the rest.
const MAX_LIST_HEIGHT = 'max-h-[7.5rem]';

export function AlertPanel({ alerts }: { alerts: ScheduleAlert[] }) {
  const hasWarning = alerts.some((a) => a.level === 'warning');
  return (
    <InspectorCard
      title="注意"
      aside={alerts.length > 0 && <span className={`text-xs tabular-nums ${MUTED}`}>{alerts.length}</span>}
      label="注意"
      role={hasWarning ? 'alert' : undefined}
      testId="alert-panel"
    >
      {alerts.length === 0 ? (
        <p className="mt-1 text-sm text-emerald-600 dark:text-emerald-400">一切正常</p>
      ) : (
        <ul className={`${MAX_LIST_HEIGHT} mt-1.5 space-y-1 overflow-y-auto pr-1`}>
          {alerts.map((a) => {
            const style = LEVEL[a.level];
            return (
              <li key={a.id} className="flex items-start gap-2 text-sm leading-snug">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-label={style.label} />
                <span className="min-w-0">
                  <span className={`font-medium ${style.text}`}>{a.title}</span>
                  {a.detail && <span className={MUTED}> · {a.detail}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </InspectorCard>
  );
}

import type { ReactNode } from 'react';

export const MUTED = 'text-slate-600 dark:text-neutral-400';

interface Props {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  label?: string;
  testId?: string;
  role?: string;
  className?: string;
}

export function InspectorCard({ title, aside, children, label, testId, role, className = '' }: Props) {
  return (
    <section
      aria-label={label}
      role={role}
      data-testid={testId}
      className={`rounded-2xl border border-slate-900/[0.12] bg-slate-50/90 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-neutral-800/60 dark:shadow-none ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={`text-xs ${MUTED}`}>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

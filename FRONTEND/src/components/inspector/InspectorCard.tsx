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
      className={`rounded-2xl border border-black/[0.06] bg-white/80 p-3 dark:border-white/[0.08] dark:bg-neutral-800/60 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={`text-xs ${MUTED}`}>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

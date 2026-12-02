import type { HTMLAttributes } from 'react';

const BASE =
    'backdrop-blur-xl bg-white/90 dark:bg-[#1C1C1E]/75 border border-slate-900/[0.12] dark:border-white/[0.08] shadow-[0_8px_28px_rgba(15,23,42,0.09)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]';

export function GlassPanel({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
    return <div className={`${BASE} ${className}`} {...rest} />;
}

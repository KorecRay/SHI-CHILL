import type { HTMLAttributes } from 'react';

const BASE =
    'backdrop-blur-xl bg-white/70 dark:bg-[#1C1C1E]/75 border border-black/[0.06] dark:border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.04)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]';

export function GlassPanel({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
    return <div className={`${BASE} ${className}`} {...rest} />;
}

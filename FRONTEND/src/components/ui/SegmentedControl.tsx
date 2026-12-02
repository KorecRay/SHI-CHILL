import type { ReactNode } from 'react';

export interface SegmentOption {
    key: string;
    label: ReactNode;
}

interface Props {
    options: SegmentOption[];
    value: string;
    onChange: (key: string) => void;
    activeClassFor?: (key: string) => string;
    className?: string;
    ariaLabel?: string;
}

const DEFAULT_ACTIVE = 'text-blue-600 dark:text-blue-400 font-medium';

export function SegmentedControl({ options, value, onChange, activeClassFor, className = '', ariaLabel }: Props) {
    const n = options.length;
    const index = options.findIndex((o) => o.key === value);
    return (
        <div
            role="tablist"
            aria-label={ariaLabel}
            className={`relative grid rounded-xl border border-slate-900/[0.06] bg-slate-900/[0.08] p-0.5 dark:border-transparent dark:bg-white/10 ${className}`}
            style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
        >
            {index >= 0 && (
                <span
                    aria-hidden="true"
                    className="absolute inset-y-0.5 left-0.5 rounded-[10px] bg-white shadow-sm transition-transform duration-200 ease-out dark:bg-neutral-700"
                    style={{ width: `calc((100% - 4px) / ${n})`, transform: `translateX(${index * 100}%)` }}
                />
            )}
            {options.map((o) => {
                const active = o.key === value;
                return (
                    <button
                        key={o.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChange(o.key)}
                        className={`relative z-10 truncate rounded-[10px] px-2 py-1 text-xs transition-colors ${active ? (activeClassFor?.(o.key) ?? DEFAULT_ACTIVE) : 'text-slate-700 dark:text-neutral-400'
                            }`}
                    >
                        {o.label}
                    </button>
                );
            })}
        </div>
    );
}

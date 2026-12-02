import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white rounded-xl py-2.5 font-medium shadow-sm active:scale-[0.98]',
  secondary: 'bg-slate-900/[0.08] text-slate-800 dark:bg-white/10 dark:text-neutral-100 hover:bg-slate-900/[0.14] dark:hover:bg-white/15 rounded-xl py-2.5',
  danger: 'text-rose-600 dark:text-rose-500 hover:bg-rose-500/10 rounded-xl py-2',
  ghost: 'text-slate-700 dark:text-neutral-400 hover:bg-slate-900/[0.08] dark:hover:bg-white/10 rounded-xl py-2',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = 'secondary', className = '', type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 px-4 text-sm transition disabled:opacity-40 disabled:pointer-events-none ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

export function IconButton({ className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-base text-slate-700 dark:text-neutral-300 transition hover:bg-slate-900/[0.08] dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none ${className}`}
      {...rest}
    />
  );
}

import type { ReactNode } from 'react';
import { Modal } from '../components/modals/Modal';
import { Button } from '../components/ui/Button';
import { SpinnerIcon } from '../components/ui/icons';

export const MUTED = 'text-slate-600 dark:text-neutral-400';
export const CARD = 'rounded-2xl border border-slate-900/[0.12] bg-slate-50/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-neutral-800/60 dark:shadow-none';
export const FIELD =
  'rounded-xl border border-slate-900/[0.10] bg-slate-900/[0.05] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-white/[0.08] dark:bg-white/[0.08]';

export function PageTitle({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {aside}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
      {message}
    </p>
  );
}

export function Loading({ label = '讀取中…' }: { label?: string }) {
  return (
    <p className={`flex items-center gap-1.5 text-sm ${MUTED}`}>
      <SpinnerIcon className="animate-spin" />
      {label}
    </p>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className={`${CARD} px-4 py-3`}>
      <div className={`text-xs ${MUTED}`}>{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className={`mt-0.5 text-xs ${MUTED}`}>{sub}</div>}
    </div>
  );
}

/** A plain table that scrolls sideways on a narrow screen instead of squeezing columns. */
export function Table({ head, rows, empty, onRow }: { head: string[]; rows: ReactNode[][]; empty: string; onRow?: (i: number) => void }) {
  return (
    <div className={`${CARD} overflow-x-auto`}>
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead>
          <tr className={`border-b border-black/[0.06] text-xs dark:border-white/[0.08] ${MUTED}`}>
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={head.length} className={`px-3 py-6 text-center ${MUTED}`}>
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((cells, i) => (
              <tr
                key={i}
                onClick={onRow ? () => onRow(i) : undefined}
                className={onRow ? 'cursor-pointer transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]' : ''}
              >
                {cells.map((c, j) => (
                  <td key={j} className="whitespace-nowrap px-3 py-2 tabular-nums">
                    {c}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ offset, limit, total, onPage, busy }: { offset: number; limit: number; total: number; onPage: (offset: number) => void; busy?: boolean }) {
  const size = limit || 1;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.floor(offset / size) + 1;
  return (
    <div className={`mt-2 flex items-center justify-end gap-2 text-xs tabular-nums ${MUTED}`}>
      <span>
        共 {total} 筆 · 第 {current} / {pages} 頁
      </span>
      <Button variant="ghost" className="!px-2 !py-1" disabled={busy || offset <= 0} onClick={() => onPage(Math.max(0, offset - size))}>
        上一頁
      </Button>
      <Button variant="ghost" className="!px-2 !py-1" disabled={busy || offset + size >= total} onClick={() => onPage(offset + size)}>
        下一頁
      </Button>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button variant="primary" onClick={onConfirm} disabled={busy}>
            {busy && <SpinnerIcon className="animate-spin" />}
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed">{message}</div>
    </Modal>
  );
}

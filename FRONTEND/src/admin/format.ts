import type { LoadStats } from './api';

/** Average decide time: one decimal under 10 ms, whole numbers above, — when nothing was decided. */
export function formatMs(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 10) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}

/** Thousands separators keep big counters readable. */
export const formatCount = (n: number) => n.toLocaleString('en-US');

export interface LoadItem {
  label: string;
  value: string;
}

/** The load panel's rows, in display order. */
export function loadItems(load: LoadStats): LoadItem[] {
  return [
    { label: '排隊中', value: formatCount(load.queued) },
    { label: '近 1 分鐘受理', value: formatCount(load.accepted1m) },
    { label: '近 5 分鐘受理', value: formatCount(load.accepted5m) },
    { label: '近 5 分鐘被冷卻擋下', value: formatCount(load.cooldownRejected5m) },
    { label: '平均判定時間（5 分鐘）', value: formatMs(load.avgDecideMs5m) },
  ];
}

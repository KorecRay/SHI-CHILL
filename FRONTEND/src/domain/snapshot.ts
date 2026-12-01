import type { Snapshot } from './history';

const without = (ids: string[], id: string) => ids.filter((x) => x !== id);
const with_ = (ids: string[], id: string) => (ids.includes(id) ? ids : [...ids, id]);

export function toScheduled(s: Snapshot, id: string): Snapshot {
    return { scheduledIds: with_(s.scheduledIds, id), holdingIds: without(s.holdingIds, id) };
}

export function toHolding(s: Snapshot, id: string): Snapshot {
    return { scheduledIds: without(s.scheduledIds, id), holdingIds: with_(s.holdingIds, id) };
}

export function removeAll(s: Snapshot, id: string): Snapshot {
    return { scheduledIds: without(s.scheduledIds, id), holdingIds: without(s.holdingIds, id) };
}

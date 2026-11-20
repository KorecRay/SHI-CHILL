export interface Snapshot {
    scheduledIds: string[];
    holdingIds: string[];
}

export interface History {
    past: Snapshot[];
    future: Snapshot[];
}

export const HISTORY_LIMIT = 25;

export const emptyHistory = (): History => ({ past: [], future: [] });

export function pushHistory(h: History, current: Snapshot): History {
    return { past: [...h.past, current].slice(-HISTORY_LIMIT), future: [] };
}

export function undoHistory(h: History, current: Snapshot): { history: History; snapshot: Snapshot } | null {
    const prev = h.past[h.past.length - 1];
    if (!prev) return null;
    return {
        snapshot: prev,
        history: { past: h.past.slice(0, -1), future: [current, ...h.future].slice(0, HISTORY_LIMIT) },
    };
}

export function redoHistory(h: History, current: Snapshot): { history: History; snapshot: Snapshot } | null {
    const next = h.future[0];
    if (!next) return null;
    return {
        snapshot: next,
        history: { past: [...h.past, current].slice(-HISTORY_LIMIT), future: h.future.slice(1) },
    };
}

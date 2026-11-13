import { useSyncExternalStore } from 'react';
import { getActiveDrag, subscribeDrag } from './dragPayload';

export function useDragActive() {
    return useSyncExternalStore(subscribeDrag, getActiveDrag);
}

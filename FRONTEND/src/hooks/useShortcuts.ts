import { useEffect } from 'react';
import { useScheduleStore } from '../stores/scheduleStore';

function isTyping(t: EventTarget | null): boolean {
    return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

export function useShortcuts() {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
            const key = e.key.toLowerCase();
            const { undo, redo } = useScheduleStore.getState();
            if (key === 'z' && !e.shiftKey) undo();
            else if (key === 'y' || (key === 'z' && e.shiftKey)) redo();
            else return;
            e.preventDefault();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
}

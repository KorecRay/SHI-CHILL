import type { DragEvent } from 'react';

export type DragSource = 'catalog' | 'grid' | 'dock';
export interface DragPayload {
  courseId: string;
  from: DragSource;
}

const MIME = 'application/x-ntnu-course';

/** dataTransfer contents are unreadable during dragover, so the in-flight payload is mirrored here. */
let active: DragPayload | null = null;
const listeners = new Set<() => void>();

function setActive(p: DragPayload | null) {
  active = p;
  listeners.forEach((l) => l());
}

export const subscribeDrag = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getActiveDrag = () => active;

export function startDrag(e: DragEvent, payload: DragPayload) {
  e.dataTransfer.setData(MIME, JSON.stringify(payload));
  e.dataTransfer.setData('text/plain', payload.courseId);
  e.dataTransfer.effectAllowed = 'move';
  // Re-rendering synchronously inside dragstart makes Chrome cancel the drag.
  setTimeout(() => setActive(payload), 0);
}

export function endDrag() {
  setActive(null);
}

export function readDrop(e: DragEvent): DragPayload | null {
  const raw = e.dataTransfer.getData(MIME);
  endDrag();
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v === 'object' && v !== null && 'courseId' in v && 'from' in v) {
      const { courseId, from } = v as DragPayload;
      if (typeof courseId === 'string' && (from === 'catalog' || from === 'grid' || from === 'dock')) {
        return { courseId, from };
      }
    }
  } catch {
    /* malformed payload from another source */
  }
  return null;
}

export function allowDrop(e: DragEvent) {
  if (active) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }
}

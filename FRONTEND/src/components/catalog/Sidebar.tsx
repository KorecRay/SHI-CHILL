import { useRef, useState } from 'react';
import { importBackup } from '../../features/export/backup';
import { allowDrop, readDrop } from '../../hooks/dragPayload';
import { useDragActive } from '../../hooks/useDragActive';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { GlassPanel } from '../ui/GlassPanel';
import { SearchFilterBar } from './SearchFilterBar';
import { VirtualCourseList } from './VirtualCourseList';

const HEADER_BTN = 'rounded-lg bg-black/5 px-2.5 py-1 text-xs hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20';

export function Sidebar() {
  const remove = useScheduleStore((s) => s.remove);
  const openModal = useUiStore((s) => s.openModal);
  const drag = useDragActive();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const removable = drag !== null && drag.from !== 'catalog';

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      await importBackup(file);
      setMessage(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '匯入失敗');
    }
  };

  return (
    <GlassPanel
      className={`relative flex min-h-0 w-full flex-col rounded-3xl !bg-white/60 !backdrop-blur-2xl transition dark:!bg-neutral-900/60 ${
        removable ? 'ring-2 ring-rose-500/50' : ''
      }`}
      onDragOver={allowDrop}
      onDrop={(e) => {
        const p = readDrop(e);
        if (p && p.from !== 'catalog') remove(p.courseId);
      }}
    >
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h2 className="text-lg font-semibold tracking-tight">課程庫</h2>
        <div className="flex gap-1.5">
          <button type="button" className={HEADER_BTN} onClick={() => fileRef.current?.click()}>
            匯入
          </button>
          <button type="button" className={HEADER_BTN} onClick={() => openModal({ kind: 'export' })}>
            檔案
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void onImport(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      {message && <div className="mx-4 mb-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-500">{message}</div>}
      <SearchFilterBar />
      <VirtualCourseList />
      {removable && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-3xl bg-rose-500/10 text-sm font-medium text-rose-500">
          放開以移除課程
        </div>
      )}
    </GlassPanel>
  );
}

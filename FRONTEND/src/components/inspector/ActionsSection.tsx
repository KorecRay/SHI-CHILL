import { useEffect, useState } from 'react';
import { exportBackup } from '../../features/export/backup';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { Button } from '../ui/Button';
import { DownloadIcon, FileIcon, TrashIcon } from '../ui/icons';

export function ActionsSection() {
  const clearSchedule = useScheduleStore((s) => s.clearSchedule);
  const hasCourses = useScheduleStore((s) => s.scheduledIds.length > 0);
  const openModal = useUiStore((s) => s.openModal);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" className="w-full min-w-0 whitespace-nowrap" onClick={() => openModal({ kind: 'export' })}>
          <DownloadIcon className="shrink-0" />
          下載 PDF
        </Button>
        <Button className="w-full min-w-0 whitespace-nowrap" title="儲存專案 / 匯出 JSON" onClick={exportBackup}>
          <FileIcon className="shrink-0" />
          匯出 JSON
        </Button>
      </div>
      <Button
        variant="danger"
        className={`w-full ${armed ? '!bg-rose-500/10' : ''}`}
        disabled={!hasCourses}
        onClick={() => {
          if (armed) {
            clearSchedule();
            setArmed(false);
          } else {
            setArmed(true);
          }
        }}
      >
        <TrashIcon />
        {armed ? '再按一次確認清空' : '清空課表'}
      </Button>
    </div>
  );
}

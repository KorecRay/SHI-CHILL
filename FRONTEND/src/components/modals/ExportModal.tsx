import { useEffect, useState } from 'react';
import { exportBackup } from '../../features/export/backup';
import { captureTimetable, savePdf } from '../../features/export/pdf';
import { useScheduleStore } from '../../stores/scheduleStore';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

type Preview =
  | { state: 'loading' }
  | { state: 'ready'; canvas: HTMLCanvasElement; url: string }
  | { state: 'error'; message: string };

export function ExportModal({ onClose }: { onClose: () => void }) {
  const semester = useScheduleStore((s) => s.semester);
  const [preview, setPreview] = useState<Preview>({ state: 'loading' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    captureTimetable().then(
      (canvas) => !cancelled && setPreview({ state: 'ready', canvas, url: canvas.toDataURL('image/png') }),
      (e: unknown) => !cancelled && setPreview({ state: 'error', message: e instanceof Error ? e.message : '產生預覽失敗' }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const download = async () => {
    if (preview.state !== 'ready') return;
    setSaving(true);
    try {
      await savePdf(preview.canvas, `ntnu-schedule-${semester}.pdf`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="匯出課表"
      onClose={onClose}
      widthClass="max-w-3xl"
      footer={
        <>
          <Button onClick={exportBackup}>匯出 JSON 備份</Button>
          <Button variant="primary" onClick={download} disabled={preview.state !== 'ready' || saving}>
            {saving ? '產生中…' : '下載 PDF'}
          </Button>
        </>
      }
    >
      {preview.state === 'loading' && <div className="py-16 text-center text-sm text-slate-600 dark:text-slate-400">產生預覽中…</div>}
      {preview.state === 'error' && <div className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-500">{preview.message}</div>}
      {preview.state === 'ready' && (
        <img src={preview.url} alt="課表預覽" className="w-full rounded-xl border border-black/10 bg-white" />
      )}
    </Modal>
  );
}

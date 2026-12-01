import { Modal } from './Modal';

const TIPS: [string, string][] = [
  ['排課', '把左側課程卡片拖到課表，或點開課程按「排入課表」。'],
  ['暫存', '把課程拖到下方的暫存區，稍後再決定要不要排。'],
  ['移除', '把課表或暫存區上的課程拖回左側課程庫。'],
  ['衝堂', '時段重疊時會跳出警告，選「覆蓋」會把原有課程移到暫存。'],
  ['復原', 'Ctrl+Z 復原、Ctrl+Y 或 Ctrl+Shift+Z 重做，最多 25 步。'],
  ['儲存', '登入後按右上角「儲存」同步到雲端（每 10 秒最多一次）；未登入時只存在這個瀏覽器。'],
];

export function InfoModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="說明與教學" onClose={onClose}>
      <dl className="space-y-3">
        {TIPS.map(([k, v]) => (
          <div key={k} className="flex gap-3 text-sm">
            <dt className="w-10 shrink-0 font-semibold text-blue-600 dark:text-blue-400">{k}</dt>
            <dd className="text-slate-600 dark:text-neutral-300">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

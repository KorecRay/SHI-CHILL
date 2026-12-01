import { SAVE_COOLDOWN_MS } from '../../stores/syncEngine';
import { Button } from '../ui/Button';
import { ClockIcon } from '../ui/icons';
import { Modal } from './Modal';

export function SaveCooldownModal({ onClose }: { onClose: () => void }) {
    return (
        <Modal
            title="儲存得太快了"
            onClose={onClose}
            widthClass="max-w-sm"
            footer={
                <Button variant="primary" className="w-full" onClick={onClose} autoFocus>
                    知道了
                </Button>
            }
        >
            <div className="flex flex-col items-center gap-3 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 text-2xl text-amber-500">
                    <ClockIcon />
                </span>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-neutral-300">
                    為了節省伺服器資源，每 {SAVE_COOLDOWN_MS / 1000} 秒只能儲存一次。
                    <br />
                    你的修改都還在，請稍候再按一次「儲存」。
                </p>
            </div>
        </Modal>
    );
}

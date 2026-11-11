import { useUiStore } from '../../stores/uiStore';
import { IconButton } from '../ui/Button';
import { InfoIcon } from '../ui/icons';

export function InfoButton() {
    const openModal = useUiStore((s) => s.openModal);
    return (
        <IconButton onClick={() => openModal({ kind: 'info' })} title="說明與教學" aria-label="說明與教學">
            <InfoIcon />
        </IconButton>
    );
}

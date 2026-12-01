import { useUiStore } from '../../stores/uiStore';
import { AuthModal } from './AuthModal';
import { ConflictModal } from './ConflictModal';
import { CourseDetailModal } from './CourseDetailModal';
import { ExportModal } from './ExportModal';
import { InfoModal } from './InfoModal';
import { SaveCooldownModal } from './SaveCooldownModal';

export function Modals() {
    const modal = useUiStore((s) => s.modal);
    const close = useUiStore((s) => s.closeModal);

    return (
        <>
            {modal?.kind === 'detail' && <CourseDetailModal courseId={modal.courseId} onClose={close} />}
            {modal?.kind === 'auth' && <AuthModal onClose={close} />}
            {modal?.kind === 'export' && <ExportModal onClose={close} />}
            {modal?.kind === 'info' && <InfoModal onClose={close} />}
            {modal?.kind === 'saveCooldown' && <SaveCooldownModal onClose={close} />}
            <ConflictModal />
        </>
    );
}

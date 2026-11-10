import { useScheduleStore } from '../../stores/scheduleStore';
import { IconButton } from '../ui/Button';
import { RedoIcon, UndoIcon } from '../ui/icons';

export function UndoRedoButtons() {
    const canUndo = useScheduleStore((s) => s.history.past.length > 0);
    const canRedo = useScheduleStore((s) => s.history.future.length > 0);
    const undo = useScheduleStore((s) => s.undo);
    const redo = useScheduleStore((s) => s.redo);
    return (
        <div className="flex items-center">
            <IconButton onClick={undo} disabled={!canUndo} title="復原 (Ctrl+Z)" aria-label="復原">
                <UndoIcon />
            </IconButton>
            <IconButton onClick={redo} disabled={!canRedo} title="重做 (Ctrl+Y)" aria-label="重做">
                <RedoIcon />
            </IconButton>
        </div>
    );
}

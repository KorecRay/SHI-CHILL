import { COLOR_MODES } from '../../domain/categories';
import { useScheduleStore } from '../../stores/scheduleStore';
import { useUiStore } from '../../stores/uiStore';
import { IconButton } from '../ui/Button';
import { ClockIcon, PaletteIcon } from '../ui/icons';
import { SegmentedControl } from '../ui/SegmentedControl';
import { CategoryPills } from './CategoryPills';

export function TimetableToolbar() {
    const showTime = useScheduleStore((s) => s.settings.showPeriodTime);
    const colorMode = useScheduleStore((s) => s.settings.colorMode);
    const setShowTime = useScheduleStore((s) => s.setShowPeriodTime);
    const setColorMode = useScheduleStore((s) => s.setColorMode);
    const editMode = useUiStore((s) => s.editMode);
    const setEditMode = useUiStore((s) => s.setEditMode);

    return (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <IconButton
                onClick={() => setShowTime(!showTime)}
                title={showTime ? '隱藏節次時間' : '顯示節次時間'}
                aria-pressed={showTime}
                className={showTime ? '!text-blue-600 dark:!text-blue-400' : ''}
            >
                <ClockIcon />
            </IconButton>
            <CategoryPills />
            <IconButton
                onClick={() => setColorMode((colorMode + 1) % COLOR_MODES.length)}
                title={`配色：${COLOR_MODES[colorMode]?.label ?? ''}`}
                aria-label="切換配色"
            >
                <PaletteIcon />
            </IconButton>
            <SegmentedControl
                className="w-28"
                ariaLabel="檢視或編輯模式"
                options={[
                    { key: 'view', label: '檢視' },
                    { key: 'edit', label: '編輯' },
                ]}
                value={editMode ? 'edit' : 'view'}
                onChange={(k) => setEditMode(k === 'edit')}
            />
        </div>
    );
}

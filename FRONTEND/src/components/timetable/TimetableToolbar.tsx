import { COLOR_MODES } from '../../domain/categories';
import { useScheduleStore } from '../../stores/scheduleStore';
import { CENTER_VIEWS, useUiStore } from '../../stores/uiStore';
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
    const centerView = useUiStore((s) => s.centerView);
    const setCenterView = useUiStore((s) => s.setCenterView);

    const viewSwitch = (
        <SegmentedControl
            className="w-44 shrink-0 sm:w-52"
            ariaLabel="排課、選課、學分或結果"
            options={[
                { key: 'plan', label: '排課' },
                { key: 'enroll', label: '選課' },
                { key: 'credits', label: '學分' },
                { key: 'results', label: '結果' },
            ]}
            value={centerView}
            onChange={(k) => setCenterView(CENTER_VIEWS.find((v) => v === k) ?? 'plan')}
        />
    );

    if (centerView !== 'plan') {
        return <div className="flex flex-wrap items-center gap-2 px-3 py-2">{viewSwitch}</div>;
    }

    return (
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-3">
            {viewSwitch}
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
                className="w-24 shrink-0 sm:w-28"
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

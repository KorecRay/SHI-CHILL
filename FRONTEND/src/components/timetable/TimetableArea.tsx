import { useUiStore } from '../../stores/uiStore';
import { EnrollView } from '../enroll/EnrollView';
import { GlassPanel } from '../ui/GlassPanel';
import { HoldingArea } from './HoldingArea';
import { TimetableGrid } from './TimetableGrid';
import { TimetableToolbar } from './TimetableToolbar';

export function TimetableArea() {
    const enrolling = useUiStore((s) => s.centerView === 'enroll');
    return (
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <GlassPanel className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
                <TimetableToolbar />
                {enrolling ? <EnrollView /> : <TimetableGrid />}
            </GlassPanel>
            {!enrolling && <HoldingArea />}
        </section>
    );
}

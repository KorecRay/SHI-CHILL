import { useUiStore } from '../../stores/uiStore';
import { CreditMapView } from '../credits/CreditMapView';
import { EnrollResultView } from '../enroll/EnrollResultView';
import { EnrollView } from '../enroll/EnrollView';
import { GlassPanel } from '../ui/GlassPanel';
import { HoldingArea } from './HoldingArea';
import { TimetableGrid } from './TimetableGrid';
import { TimetableToolbar } from './TimetableToolbar';

export function TimetableArea() {
    const view = useUiStore((s) => s.centerView);
    return (
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <GlassPanel className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
                <TimetableToolbar />
                {view === 'enroll' ? <EnrollView /> : view === 'credits' ? <CreditMapView /> : view === 'results' ? <EnrollResultView /> : <TimetableGrid />}
            </GlassPanel>
            {view === 'plan' && <HoldingArea />}
        </section>
    );
}

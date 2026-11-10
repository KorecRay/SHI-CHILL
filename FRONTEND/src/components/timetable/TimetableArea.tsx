import { GlassPanel } from '../ui/GlassPanel';
import { HoldingArea } from './HoldingArea';
import { TimetableGrid } from './TimetableGrid';
import { TimetableToolbar } from './TimetableToolbar';

export function TimetableArea() {
    return (
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <GlassPanel className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
                <TimetableToolbar />
                <TimetableGrid />
            </GlassPanel>
            <HoldingArea />
        </section>
    );
}

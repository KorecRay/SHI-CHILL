import { Sidebar } from './components/catalog/Sidebar';
import { Inspector } from './components/inspector/Inspector';
import { Modals } from './components/modals/Modals';
import { Navbar } from './components/navbar/Navbar';
import { SyncNotice } from './components/navbar/SyncNotice';
import { TimetableArea } from './components/timetable/TimetableArea';
import { Rail } from './components/ui/Rail';
import { useShortcuts } from './hooks/useShortcuts';

export function App() {
    useShortcuts();
    return (
        <div className="flex h-dvh flex-col overflow-x-hidden bg-[#E5E5E7] text-slate-900 dark:bg-black dark:text-white">
            <Navbar />
            <main className="flex min-h-0 flex-1 gap-3 p-3">
                <Rail side="left">
                    <Sidebar />
                </Rail>
                <TimetableArea />
                <Rail side="right">
                    <Inspector />
                </Rail>
            </main>
            <SyncNotice />
            <Modals />
        </div>
    );
}

import { useUiStore } from '../../stores/uiStore';
import { GlassPanel } from '../ui/GlassPanel';
import { IconButton } from '../ui/Button';
import { SidebarLeftIcon, SidebarRightIcon } from '../ui/icons';
import { InfoButton } from './InfoButton';
import { SemesterSelector } from './SemesterSelector';
import { SyncIndicator } from './SyncIndicator';
import { ThemeToggle } from './ThemeToggle';
import { UndoRedoButtons } from './UndoRedoButtons';
import { UserProfileButton } from './UserProfileButton';

export function Navbar() {
    const drawer = useUiStore((s) => s.drawer);
    const setDrawer = useUiStore((s) => s.setDrawer);
    return (
        <header className="relative z-30 px-2 pt-2 sm:px-3 sm:pt-3">
            <GlassPanel className="flex h-12 items-center justify-between gap-1 rounded-full px-2 sm:h-14 sm:gap-2 sm:px-3">
                <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                    <IconButton
                        className="lg:hidden"
                        aria-label="開啟課程庫"
                        onClick={() => setDrawer(drawer === 'left' ? null : 'left')}
                    >
                        <SidebarLeftIcon />
                    </IconButton>
                    <h1 className="hidden px-1 text-base font-semibold tracking-tight sm:block">
                        師憩 &nbsp; SHI - <span className="hidden text-blue-600 dark:text-blue-400 sm:inline">CHILL</span>
                    </h1>
                    <SemesterSelector />
                </div>
                <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                    <SyncIndicator />
                    <UndoRedoButtons />
                    <ThemeToggle />
                    <div className="hidden sm:block">
                        <InfoButton />
                    </div>
                    <UserProfileButton />
                    <IconButton
                        className="lg:hidden"
                        aria-label="開啟統計面板"
                        onClick={() => setDrawer(drawer === 'right' ? null : 'right')}
                    >
                        <SidebarRightIcon />
                    </IconButton>
                </div>
            </GlassPanel>
        </header>
    );
}

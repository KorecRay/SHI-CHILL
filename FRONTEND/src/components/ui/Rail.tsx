import type { ReactNode } from 'react';
import { useUiStore } from '../../stores/uiStore';

interface Props {
    side: 'left' | 'right';
    children: ReactNode;
}

/** Static column from lg up, slide-over drawer below it. */
export function Rail({ side, children }: Props) {
    const drawer = useUiStore((s) => s.drawer);
    const setDrawer = useUiStore((s) => s.setDrawer);
    const open = drawer === side;
    const anchor = side === 'left' ? 'left-0' : 'right-0';
    const closed = side === 'left' ? '-translate-x-full' : 'translate-x-full';
    return (
        <>
            {open && (
                <div
                    className="fixed inset-0 z-30 animate-fadeIn bg-black/30 lg:hidden"
                    onClick={() => setDrawer(null)}
                    aria-hidden="true"
                />
            )}
            <aside
                className={`fixed inset-y-0 ${anchor} z-40 flex w-[320px] max-w-[88vw] p-3 transition-transform duration-300 ease-out lg:static lg:z-auto lg:w-[300px] lg:max-w-none lg:translate-x-0 lg:p-0 xl:w-[320px] ${
                    open ? 'translate-x-0' : `${closed} pointer-events-none lg:pointer-events-auto`
                }`}
            >
                {children}
            </aside>
        </>
    );
}

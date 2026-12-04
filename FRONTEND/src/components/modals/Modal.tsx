import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '../ui/Button';
import { XIcon } from '../ui/icons';

interface Props {
    title: string;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    widthClass?: string;
}

export function Modal({ title, onClose, children, footer, widthClass = 'max-w-md' }: Props) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    // Portaled to <body>: a parent with transform or backdrop-filter would otherwise pin `fixed` to itself, not the screen.
    return createPortal(
        <div
            className="fixed inset-0 z-50 flex animate-fadeIn items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className={`flex max-h-[88vh] w-full animate-popIn flex-col rounded-3xl border border-slate-900/[0.12] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.08] dark:bg-[#1C1C1E]/95 ${widthClass}`}
            >
                <div className="flex items-center justify-between px-5 pt-4">
                    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
                    <IconButton onClick={onClose} aria-label="關閉">
                        <XIcon />
                    </IconButton>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
                {footer && <div className="flex flex-wrap justify-end gap-2 px-5 pb-5">{footer}</div>}
            </div>
        </div>,
        document.body,
    );
}

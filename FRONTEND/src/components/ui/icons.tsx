import type { ReactNode, SVGProps } from 'react';

function make(children: ReactNode) {
    return function Icon(props: SVGProps<SVGSVGElement>) {
        return (
            <svg
                viewBox="0 0 24 24"
                width="1em"
                height="1em"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                {...props}
            >
                {children}
            </svg>
        );
    };
}

export const SearchIcon = make(
    <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
    </>,
);
export const CheckIcon = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const CheckCircleIcon = make(
    <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12.5 3 3 5-6" />
    </>,
);
export const ClockIcon = make(
    <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
    </>,
);
export const UndoIcon = make(
    <>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </>,
);
export const RedoIcon = make(
    <>
        <path d="m15 14 5-5-5-5" />
        <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </>,
);
export const SunIcon = make(
    <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>,
);
export const MoonIcon = make(<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />);
export const MonitorIcon = make(
    <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
    </>,
);
export const UserIcon = make(
    <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
    </>,
);
export const InfoIcon = make(
    <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
    </>,
);
export const MapPinIcon = make(
    <>
        <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
        <circle cx="12" cy="10" r="2.3" />
    </>,
);
export const XIcon = make(<path d="M6 6l12 12M18 6 6 18" />);
export const TrashIcon = make(
    <>
        <path d="M4 7h16M10 11v6M14 11v6" />
        <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>,
);
export const CloudIcon = make(<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9H7Z" />);
export const DownloadIcon = make(
    <>
        <path d="M12 4v11M7 11l5 5 5-5" />
        <path d="M5 20h14" />
    </>,
);
export const UploadIcon = make(
    <>
        <path d="M12 16V5M7 9l5-5 5 5" />
        <path d="M5 20h14" />
    </>,
);
export const SidebarLeftIcon = make(
    <>
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M9 4v16" />
    </>,
);
export const SidebarRightIcon = make(
    <>
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M15 4v16" />
    </>,
);
export const ChevronDownIcon = make(<path d="m6 9 6 6 6-6" />);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = make(<path d="M5 12h14" />);
export const ResetIcon = make(
    <>
        <path d="M4 12a8 8 0 1 0 3-6.2" />
        <path d="M4 4v5h5" />
    </>,
);
export const PaletteIcon = make(
    <>
        <path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.3.2-2.3 1.5-2.3H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3Z" />
        <path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01" />
    </>,
);
export const LogoutIcon = make(
    <>
        <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
        <path d="m15 8 4 4-4 4M19 12H9" />
    </>,
);
export const FileIcon = make(
    <>
        <path d="M6 3h8l4 4v14H6Z" />
        <path d="M14 3v4h4" />
    </>,
);
export const SpinnerIcon = make(<path d="M12 3a9 9 0 1 0 9 9" />);

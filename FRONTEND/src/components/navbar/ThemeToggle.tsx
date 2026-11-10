import type { ReactNode } from 'react';
import { useTheme, type ThemeChoice } from '../../hooks/useTheme';
import { IconButton } from '../ui/Button';
import { MonitorIcon, MoonIcon, SunIcon } from '../ui/icons';

const VIEW: Record<ThemeChoice, { label: string; icon: ReactNode }> = {
    system: { label: '跟隨系統', icon: <MonitorIcon /> },
    light: { label: '淺色模式', icon: <SunIcon /> },
    dark: { label: '深色模式', icon: <MoonIcon /> },
};

export function ThemeToggle() {
    const choice = useTheme((s) => s.choice);
    const cycle = useTheme((s) => s.cycle);
    return (
        <IconButton onClick={cycle} title={`主題：${VIEW[choice].label}`} aria-label="切換主題">
            {VIEW[choice].icon}
        </IconButton>
    );
}

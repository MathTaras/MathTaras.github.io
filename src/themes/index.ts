import { lazy, type ComponentType } from 'react';
import type { CardVisualProps, ThemeId, ZoneVisualProps } from '../types';

const EnvelopeZone = lazy(() =>
    import('./EnvelopesTheme').then((m) => ({ default: m.EnvelopeZone }))
);
const EnvelopeCard = lazy(() =>
    import('./EnvelopesTheme').then((m) => ({ default: m.EnvelopeCard }))
);
const BurgerTableZone = lazy(() =>
    import('./BurgersTheme').then((m) => ({ default: m.BurgerTableZone }))
);
const BurgerCard = lazy(() =>
    import('./BurgersTheme').then((m) => ({ default: m.BurgerCard }))
);

export type ThemeConfig = {
    id: ThemeId;
    title: string;
    subtitle: string;
    bgColor: string;
    tableColor: string; // Колір підлоги
    wallColor: string;  // Колір задньої стіни
    trimColor: string;  // Колір дерев'яної балки/плинтуса
    clickableCards: boolean;
    ZoneComponent: ComponentType<ZoneVisualProps>;
    CardComponent: ComponentType<CardVisualProps>;
};

export const THEMES: Record<ThemeId, ThemeConfig> = {
    envelopes: {
        id: 'envelopes',
        title: 'Конструктор: Пошта (Конверти)',
        subtitle: 'Натисніть на конверт на дошці, щоб дістати завдання і покласти в скриньку.',
        bgColor: '#bae6fd',
        tableColor: '#e2e8f0',
        wallColor: '#dbeafe',
        trimColor: '#93c5fd',
        clickableCards: true,
        ZoneComponent: EnvelopeZone,
        CardComponent: EnvelopeCard,
    },
    burgers: {
        id: 'burgers',
        title: 'Конструктор: Бургерна',
        subtitle: 'Перетягуйте бургери із завданнями на відповідні столики.',
        bgColor: '#7ab8dc',
        tableColor: '#5e9168', // Зеленувата дерев'яна підлога, як у Красті Крабс
        wallColor: '#87c4e8',  // Блакитне вікно / морський фон позаду
        trimColor: '#7c5636',  // Теплі коричневі дерев'яні балки
        clickableCards: false,
        ZoneComponent: BurgerTableZone,
        CardComponent: BurgerCard,
    },
};

export function resolveTheme(rawTheme: string | null | undefined): ThemeConfig {
    if (rawTheme && rawTheme in THEMES) {
        return THEMES[rawTheme as ThemeId];
    }
    return THEMES.envelopes;
}
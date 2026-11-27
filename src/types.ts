export type ThemeId = 'envelopes' | 'burgers';

export type Zone = {
    id: string;
    label: string;
};

export type Card = {
    id: string;
    text: string;
    imageUrl?: string;
    x: number;
    y: number;
    initialX: number;
    initialY: number;
    isOpen?: boolean;
};

export type DraftCard = {
    id: string;
    text: string;
    imageUrl?: string;
    uploading?: boolean;
};

export type ZoneVisualProps = {
    zone: Zone;
    position: [number, number, number];
    width: number;
    isPreview?: boolean;
};

export type CardVisualProps = {
    card: Card;
    index: number;
    isDragging: boolean;
    onToggleOpen: (id: string) => void;
};
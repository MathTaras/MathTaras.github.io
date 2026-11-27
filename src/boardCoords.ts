import type { Card, DraftCard } from './types';

/** World-межі drag у GameCanvas (не роз’їжджатись із clamp). */
export const WORLD_CLAMP = {
    minX: -7.2,
    maxX: 7.2,
    minZ: -3.5,
    maxZ: 3.6,
} as const;

/** Відступ від clamp, щоб картка (з Html) не виглядала «за краєм». */
const LAYOUT_MARGIN = {
    x: 0.7,
    z: 0.45,
} as const;

export function to3D(x: number, y: number): [number, number] {
    const wx = ((x - 450) / 450) * 6.8;
    const wz = ((y - 280) / 280) * 3.8;
    return [wx, wz];
}

export function to2D(wx: number, wz: number): { x: number; y: number } {
    const x = Math.round((wx / 6.8) * 450 + 450);
    const y = Math.round((wz / 3.8) * 280 + 280);
    return { x, y };
}

/** Безпечна зона стартової сітки в 2D (всередині WORLD_CLAMP). */
export function getLayoutBounds2D() {
    const min = to2D(WORLD_CLAMP.minX + LAYOUT_MARGIN.x, WORLD_CLAMP.minZ + LAYOUT_MARGIN.z);
    const max = to2D(WORLD_CLAMP.maxX - LAYOUT_MARGIN.x, WORLD_CLAMP.maxZ - LAYOUT_MARGIN.z);
    return {
        minX: min.x,
        maxX: max.x,
        minY: min.y,
        maxY: max.y,
    };
}

/** Затискає 2D-координати картки в зону, з якої drag не викине за clamp. */
export function clampCardXY(x: number, y: number): { x: number; y: number } {
    const [wx, wz] = to3D(x, y);
    const cx = Math.min(WORLD_CLAMP.maxX, Math.max(WORLD_CLAMP.minX, wx));
    const cz = Math.min(WORLD_CLAMP.maxZ, Math.max(WORLD_CLAMP.minZ, wz));
    return to2D(cx, cz);
}

/**
 * Сітка карток завжди всередині clamp (B4).
 * Колонки 2–5 залежно від N; gap стискається, щоб остання картка не вилізла за maxY.
 */
export function layoutCards(drafts: DraftCard[]): Card[] {
    const n = drafts.length;
    if (n === 0) return [];

    const { minX, maxX, minY, maxY } = getLayoutBounds2D();
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);

    // ~4 колонки як раніше, але адаптивно для малих/великих наборів
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(n * 0.9))));
    const rows = Math.ceil(n / cols);

    const cellW = width / cols;
    const cellH = height / rows;

    return drafts.map((draft, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        // Центр комірки — рівномірно в межах bounds
        const x = Math.round(minX + cellW * (col + 0.5));
        const y = Math.round(minY + cellH * (row + 0.5));
        const clamped = clampCardXY(x, y);

        return {
            id: draft.id || `c-${Date.now()}-${index}`,
            text: draft.text.trim(),
            imageUrl: draft.imageUrl,
            x: clamped.x,
            y: clamped.y,
            initialX: clamped.x,
            initialY: clamped.y,
        };
    });
}

const DEFAULT_AVOID_DIST_PX = 100;

/**
 * Розкладає лише нові картки, уникаючи накладання на вже зайняті координати (B12).
 */
export function layoutCardsAvoiding(
    drafts: DraftCard[],
    occupied: Array<{ x: number; y: number }>,
    minDistPx = DEFAULT_AVOID_DIST_PX
): Card[] {
    if (drafts.length === 0) return [];

    const probeCount = Math.max(drafts.length + occupied.length + 8, (drafts.length + occupied.length) * 2);
    const probeSlots = layoutCards(
        Array.from({ length: probeCount }, (_, i) => ({ id: `probe-${i}`, text: '' }))
    );

    const taken = occupied.map((o) => ({ x: o.x, y: o.y }));
    const result: Card[] = [];

    for (const draft of drafts) {
        const slot =
            probeSlots.find((s) =>
                taken.every((t) => Math.hypot(s.x - t.x, s.y - t.y) >= minDistPx)
            ) ?? probeSlots[Math.min(result.length, probeSlots.length - 1)];

        const placed: Card = {
            id: draft.id || `c-${Date.now()}-${result.length}`,
            text: draft.text.trim(),
            imageUrl: draft.imageUrl,
            x: slot.x,
            y: slot.y,
            initialX: slot.x,
            initialY: slot.y,
        };
        taken.push({ x: placed.x, y: placed.y });
        result.push(placed);
    }

    return result;
}

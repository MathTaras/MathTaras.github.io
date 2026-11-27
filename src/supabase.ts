import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

/** ≥128-bit CSPRNG room id (не Math.random). */
export function generateRoomId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    }
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
}

/** @deprecated import from `boardCoords` — re-export для старих імпортів */
export { layoutCards } from './boardCoords';

/** Клієнтські ліміти Storage (серверні RLS/Edge — окремо). */
export const MAX_CARD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 МБ
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

export async function uploadCardImage(file: File): Promise<string | null> {
    if (file.size > MAX_CARD_IMAGE_BYTES) {
        alert('Файл завеликий. Максимум 5 МБ.');
        return null;
    }
    if (!ALLOWED_IMAGE_MIME.has(file.type)) {
        alert('Дозволені лише зображення: JPEG, PNG, WebP, GIF.');
        return null;
    }

    const ext = MIME_TO_EXT[file.type] || 'png';
    const fileName =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `${crypto.randomUUID()}.${ext}`
            : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    const { error } = await supabase.storage
        .from('card-images')
        .upload(fileName, file, { contentType: file.type, upsert: false });

    if (error) {
        alert('Помилка завантаження фото: ' + error.message);
        return null;
    }

    const { data } = supabase.storage.from('card-images').getPublicUrl(fileName);
    return data.publicUrl;
}

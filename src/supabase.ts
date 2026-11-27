import { createClient } from '@supabase/supabase-js';
import type { Card, DraftCard } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export function generateRoomId(): string {
    return Math.random().toString(36).substring(2, 10);
}

export function layoutCards(drafts: DraftCard[]): Card[] {
    const cols = 4;
    const startX = 40;
    const startY = 70;
    const gapX = 210;
    const gapY = 110;

    return drafts.map((draft, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        const x = startX + col * gapX;
        const y = startY + row * gapY;

        return {
            id: draft.id || `c-${Date.now()}-${index}`,
            text: draft.text.trim(),
            imageUrl: draft.imageUrl,
            x,
            y,
            initialX: x,
            initialY: y,
        };
    });
}

export async function uploadCardImage(file: File): Promise<string | null> {
    const ext = file.name.split('.').pop() || 'png';
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    const { error } = await supabase.storage
        .from('card-images')
        .upload(fileName, file, { contentType: file.type });

    if (error) {
        alert('Помилка завантаження фото: ' + error.message);
        return null;
    }

    const { data } = supabase.storage.from('card-images').getPublicUrl(fileName);
    return data.publicUrl;
}
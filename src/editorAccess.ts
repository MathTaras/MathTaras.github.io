/** Клієнтська роль «редактор кімнати» (UI). Повний захист — лише з RLS + token у БД. */

const storageKey = (roomId: string) => `miro3d_editor_${roomId}`;

/** Згенерувати секрет редактора й запам’ятати на цьому пристрої. */
export function createEditorSecret(roomId: string): string {
    const secret =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().replace(/-/g, '')
            : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    try {
        localStorage.setItem(storageKey(roomId), secret);
    } catch {
        // private mode / iframe — секрет лише в URL
    }
    return secret;
}

/** Якщо в URL є edit=… — прийняти як секрет (інший пристрій учителя). */
export function adoptEditorSecretFromUrl(roomId: string): string | null {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('edit');
    if (!fromUrl || fromUrl.length < 8) return null;
    try {
        localStorage.setItem(storageKey(roomId), fromUrl);
    } catch {
        // ignore
    }
    return fromUrl;
}

export function getStoredEditorSecret(roomId: string): string | null {
    try {
        return localStorage.getItem(storageKey(roomId));
    } catch {
        return null;
    }
}

/** Показувати Edit/Reset лише з валідним секретом (URL або localStorage). */
export function canEditRoom(roomId: string): boolean {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('edit');
    const stored = getStoredEditorSecret(roomId);

    if (fromUrl && fromUrl.length >= 8) {
        if (!stored || stored === fromUrl) {
            adoptEditorSecretFromUrl(roomId);
            return true;
        }
        // URL секрет не збігається зі збереженим — усе одно довіряємо URL (нове посилання)
        adoptEditorSecretFromUrl(roomId);
        return true;
    }

    return Boolean(stored && stored.length >= 8);
}

export function buildPlayUrl(roomId: string): string {
    const base = window.location.origin + window.location.pathname;
    return `${base}?room=${encodeURIComponent(roomId)}`;
}

export function buildEditorUrl(roomId: string, secret: string): string {
    return `${buildPlayUrl(roomId)}&edit=${encodeURIComponent(secret)}`;
}

/** Надійне копіювання тексту (Clipboard API + fallback). B7 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // iframe / permissions — fallback нижче
    }

    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '0';
        ta.style.left = '0';
        ta.style.width = '1px';
        ta.style.height = '1px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch {
        return false;
    }
}

/** Витягнути image File з paste-події (або null). */
export function imageFileFromClipboardEvent(
    e: ClipboardEvent | { clipboardData: DataTransfer | null }
): File | null {
    const items = e.clipboardData?.items;
    if (!items) return null;
    for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
            return item.getAsFile();
        }
    }
    return null;
}

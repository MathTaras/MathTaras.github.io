import { lazy, Suspense, useState } from 'react';
import { supabase } from './supabase';
import type { ThemeId } from './types';

const BoardView = lazy(() =>
    import('./components/BoardView').then((m) => ({ default: m.BoardView }))
);
const CatalogView = lazy(() =>
    import('./components/CatalogView').then((m) => ({ default: m.CatalogView }))
);
const CreatorView = lazy(() =>
    import('./components/CreatorView').then((m) => ({ default: m.CreatorView }))
);

const STORAGE_KEY = 'miro3d_unlocked_themes';

function getInitialUnlocked(): ThemeId[] {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw) as ThemeId[];
    } catch {
        // ignore
    }
    return [];
}

function LoadingFallback() {
    return (
        <div
            style={{
                height: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'system-ui, sans-serif',
                color: '#64748b',
                fontSize: 15,
            }}
        >
            Завантаження...
        </div>
    );
}

export default function App() {
    const roomId = new URLSearchParams(window.location.search).get('room');
    const [unlockedThemes, setUnlockedThemes] = useState<ThemeId[]>(getInitialUnlocked);
    const [selectedTheme, setSelectedTheme] = useState<ThemeId | null>(null);
    /** Демо без коду — можна крутити сцену, але не створювати кімнату. */
    const [isTrial, setIsTrial] = useState(false);

    const handleUnlockWithCode = async (themeId: ThemeId, code: string): Promise<boolean> => {
        const trimmed = code.trim();
        let ok = false;

        // Спочатку RPC (після міграції 001_security.sql — коди не читаються bulk)
        const { data: rpcOk, error: rpcError } = await supabase.rpc('verify_access_code', {
            p_code: trimmed,
            p_theme_id: themeId,
        });

        if (!rpcError && typeof rpcOk === 'boolean') {
            ok = rpcOk;
        } else {
            // Fallback до застосування міграції
            const { data, error } = await supabase
                .from('access_codes')
                .select('id')
                .eq('code', trimmed)
                .eq('theme_id', themeId)
                .eq('is_active', true)
                .maybeSingle();
            ok = !error && Boolean(data);
        }

        if (!ok) return false;

        const next = Array.from(new Set([...unlockedThemes, themeId]));
        setUnlockedThemes(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return true;
    };

    return (
        <Suspense fallback={<LoadingFallback />}>
            {roomId ? (
                <BoardView roomId={roomId} />
            ) : selectedTheme ? (
                <CreatorView
                    themeId={selectedTheme}
                    isTrial={isTrial}
                    onBack={() => {
                        setSelectedTheme(null);
                        setIsTrial(false);
                    }}
                    onUnlockWithCode={
                        isTrial
                            ? async (code) => {
                                  const ok = await handleUnlockWithCode(selectedTheme, code);
                                  if (ok) setIsTrial(false);
                                  return ok;
                              }
                            : undefined
                    }
                />
            ) : (
                <CatalogView
                    unlockedThemes={unlockedThemes}
                    onSelectTheme={(id) => {
                        setIsTrial(false);
                        setSelectedTheme(id);
                    }}
                    onTryTheme={(id) => {
                        setIsTrial(true);
                        setSelectedTheme(id);
                    }}
                    onUnlockWithCode={handleUnlockWithCode}
                />
            )}
        </Suspense>
    );
}

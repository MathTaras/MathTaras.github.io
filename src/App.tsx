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

    const handleUnlockWithCode = async (themeId: ThemeId, code: string): Promise<boolean> => {
        const { data, error } = await supabase
            .from('access_codes')
            .select('id')
            .eq('code', code)
            .eq('theme_id', themeId)
            .eq('is_active', true)
            .maybeSingle();

        if (error || !data) {
            return false;
        }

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
                    onBack={() => setSelectedTheme(null)}
                />
            ) : (
                <CatalogView
                    unlockedThemes={unlockedThemes}
                    onSelectTheme={(id) => setSelectedTheme(id)}
                    onUnlockWithCode={handleUnlockWithCode}
                />
            )}
        </Suspense>
    );
}

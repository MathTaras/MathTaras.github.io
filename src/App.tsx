import { useState } from 'react';
import { CreatorView } from './components/CreatorView';
import { BoardView } from './components/BoardView';
import { CatalogView } from './components/CatalogView';
import { supabase } from './supabase';
import type { ThemeId } from './types';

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

export default function App() {
    const roomId = new URLSearchParams(window.location.search).get('room');
    const [unlockedThemes, setUnlockedThemes] = useState<ThemeId[]>(getInitialUnlocked);
    const [selectedTheme, setSelectedTheme] = useState<ThemeId | null>(null);

    if (roomId) {
        return <BoardView roomId={roomId} />;
    }

    if (selectedTheme) {
        return (
            <CreatorView
                themeId={selectedTheme}
                onBack={() => setSelectedTheme(null)}
            />
        );
    }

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
        <CatalogView
            unlockedThemes={unlockedThemes}
            onSelectTheme={(id) => setSelectedTheme(id)}
            onUnlockWithCode={handleUnlockWithCode}
        />
    );
}

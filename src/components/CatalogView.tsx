import { useState } from 'react';
import { THEMES } from '../themes';
import type { ThemeId } from '../types';

type CatalogViewProps = {
    unlockedThemes: ThemeId[];
    onSelectTheme: (themeId: ThemeId) => void;
    /** Відкрити демо без коду — репетитор бачить сцену до покупки. */
    onTryTheme: (themeId: ThemeId) => void;
    onUnlockWithCode: (themeId: ThemeId, code: string) => Promise<boolean>;
};

export function CatalogView({
    unlockedThemes,
    onSelectTheme,
    onTryTheme,
    onUnlockWithCode,
}: CatalogViewProps) {
    const themeList = Object.values(THEMES);
    const [unlockingId, setUnlockingId] = useState<ThemeId | null>(null);
    const [codeInput, setCodeInput] = useState('');
    const [codeError, setCodeError] = useState('');
    const [checking, setChecking] = useState(false);

    const handleActivate = async (themeId: ThemeId) => {
        if (!codeInput.trim()) return;
        setChecking(true);
        setCodeError('');
        const ok = await onUnlockWithCode(themeId, codeInput.trim());
        setChecking(false);
        if (ok) {
            setUnlockingId(null);
            setCodeInput('');
        } else {
            setCodeError('Невірний або неактивний код');
        }
    };

    return (
        <div
            style={{
                minHeight: '100vh',
                background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
                padding: '40px 20px',
                fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
        >
            <div style={{ maxWidth: 920, margin: '0 auto' }}>
                <header style={{ textAlign: 'center', marginBottom: 40 }}>
                    <h1
                        style={{
                            fontSize: 32,
                            fontWeight: 800,
                            color: '#0f172a',
                            margin: '0 0 10px',
                        }}
                    >
                        3D-пересувалки для Miro
                    </h1>
                    <p style={{ fontSize: 16, color: '#475569', margin: 0 }}>
                        Оберіть готову 3D-сцену, додайте свої завдання та вставте на дошку за 1 хвилину.
                    </p>
                </header>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                        gap: 24,
                    }}
                >
                    {themeList.map((theme) => {
                        const isUnlocked = unlockedThemes.includes(theme.id);

                        return (
                            <div
                                key={theme.id}
                                style={{
                                    background: '#ffffff',
                                    borderRadius: 16,
                                    overflow: 'hidden',
                                    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.08)',
                                    border: '1px solid #e2e8f0',
                                    display: 'flex',
                                    flexDirection: 'column',
                                }}
                            >
                                {/* Кольорове прев'ю теми */}
                                <div
                                    style={{
                                        height: 140,
                                        background: `linear-gradient(180deg, ${theme.wallColor} 0%, ${theme.tableColor} 100%)`,
                                        position: 'relative',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        borderBottom: `6px solid ${theme.trimColor}`,
                                    }}
                                >
                                    <span
                                        style={{
                                            position: 'absolute',
                                            top: 12,
                                            right: 12,
                                            padding: '4px 10px',
                                            borderRadius: 999,
                                            fontSize: 12,
                                            fontWeight: 700,
                                            background: isUnlocked ? '#dcfce7' : 'rgba(15, 23, 42, 0.75)',
                                            color: isUnlocked ? '#166534' : '#ffffff',
                                        }}
                                    >
                                        {isUnlocked ? '✓ Доступно' : '🔒 Під замком'}
                                    </span>

                                    <div
                                        style={{
                                            background: 'rgba(255,255,255,0.9)',
                                            padding: '8px 16px',
                                            borderRadius: 12,
                                            fontWeight: 700,
                                            color: '#0f172a',
                                            fontSize: 15,
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                                        }}
                                    >
                                        {theme.title.replace('Конструктор: ', '')}
                                    </div>
                                </div>

                                <div
                                    style={{
                                        padding: 20,
                                        flex: 1,
                                        display: 'flex',
                                        flexDirection: 'column',
                                        justifyContent: 'space-between',
                                        gap: 16,
                                    }}
                                >
                                    <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
                                        {theme.subtitle}
                                    </p>

                                    {isUnlocked ? (
                                        <button
                                            type="button"
                                            onClick={() => onSelectTheme(theme.id)}
                                            style={{
                                                width: '100%',
                                                padding: '12px 16px',
                                                borderRadius: 10,
                                                border: 'none',
                                                background: '#2563eb',
                                                color: '#ffffff',
                                                fontWeight: 700,
                                                fontSize: 14,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            Налаштувати гру →
                                        </button>
                                    ) : unlockingId === theme.id ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            <div style={{ display: 'flex', gap: 8 }}>
                                                <input
                                                    type="text"
                                                    value={codeInput}
                                                    onChange={(e) => {
                                                        setCodeInput(e.target.value);
                                                        setCodeError('');
                                                    }}
                                                    placeholder="Введіть код доступу"
                                                    autoFocus
                                                    style={{
                                                        flex: 1,
                                                        padding: '10px 12px',
                                                        borderRadius: 8,
                                                        border: '1px solid #cbd5e1',
                                                        fontSize: 14,
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    disabled={checking}
                                                    onClick={() => handleActivate(theme.id)}
                                                    style={{
                                                        padding: '10px 14px',
                                                        borderRadius: 8,
                                                        border: 'none',
                                                        background: '#16a34a',
                                                        color: '#fff',
                                                        fontWeight: 700,
                                                        fontSize: 13,
                                                        cursor: 'pointer',
                                                    }}
                                                >
                                                    {checking ? '...' : 'ОК'}
                                                </button>
                                            </div>
                                            {codeError && (
                                                <div style={{ fontSize: 12, color: '#dc2626' }}>
                                                    {codeError}
                                                </div>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setUnlockingId(null);
                                                    setCodeInput('');
                                                    setCodeError('');
                                                }}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    color: '#64748b',
                                                    fontSize: 12,
                                                    cursor: 'pointer',
                                                    padding: 0,
                                                    alignSelf: 'flex-start',
                                                }}
                                            >
                                                ← Назад
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            <button
                                                type="button"
                                                onClick={() => onTryTheme(theme.id)}
                                                style={{
                                                    width: '100%',
                                                    padding: '12px 16px',
                                                    borderRadius: 10,
                                                    border: 'none',
                                                    background: '#2563eb',
                                                    color: '#ffffff',
                                                    fontWeight: 700,
                                                    fontSize: 14,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                Спробувати безкоштовно →
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setUnlockingId(theme.id);
                                                    setCodeInput('');
                                                    setCodeError('');
                                                }}
                                                style={{
                                                    width: '100%',
                                                    padding: '10px 16px',
                                                    borderRadius: 10,
                                                    border: '1px solid #cbd5e1',
                                                    background: '#f8fafc',
                                                    color: '#0f172a',
                                                    fontWeight: 600,
                                                    fontSize: 13,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                Вже є код доступу
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}


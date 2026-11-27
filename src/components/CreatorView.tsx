import { useEffect, useRef, useState, useTransition } from 'react';
import type { DraftCard, Zone } from '../types';
import { layoutCards } from '../boardCoords';
import { copyTextToClipboard, imageFileFromClipboardEvent } from '../clipboard';
import {
    buildEditorUrl,
    buildPlayUrl,
    createEditorSecret,
} from '../editorAccess';
import { MAX_CARDS } from '../limits';
import { generateRoomId, supabase, uploadCardImage } from '../supabase';
import { resolveTheme } from '../themes';
import { GameCanvas } from './GameCanvas';
import type { Card, ThemeId } from '../types';

type CreatorViewProps = {
    themeId?: ThemeId;
    onBack?: () => void;
    /** Демо до покупки: повний превʼю, без створення кімнати. */
    isTrial?: boolean;
    onUnlockWithCode?: (code: string) => Promise<boolean>;
};

export function CreatorView({
    themeId,
    onBack,
    isTrial = false,
    onUnlockWithCode,
}: CreatorViewProps = {}) {
    const envTheme = import.meta.env.VITE_THEME;
    const themeParam = new URLSearchParams(window.location.search).get('theme');
    const activeTheme = resolveTheme(themeId || envTheme || themeParam);

    const [zoneLabels, setZoneLabels] = useState<string[]>(['Правда', 'Брехня']);
    const [inputMode, setInputMode] = useState<'cards' | 'bulk'>('cards');
    const [draftCards, setDraftCards] = useState<DraftCard[]>([
        { id: 'd-1', text: '2 + 2 = 4' },
        { id: 'd-2', text: '5 × 5 = 30' },
    ]);
    const [bulkText, setBulkText] = useState<string>('2 + 2 = 4\n5 × 5 = 30\n10 : 2 = 5');
    const [loading, setLoading] = useState(false);
    const [createdUrl, setCreatedUrl] = useState<string | null>(null);
    const [editorUrl, setEditorUrl] = useState<string | null>(null);
    const [copied, setCopied] = useState<'play' | 'editor' | null>(null);
    const [copyError, setCopyError] = useState<string | null>(null);
    const [trialCode, setTrialCode] = useState('');
    const [trialCodeError, setTrialCodeError] = useState('');
    const [trialUnlocking, setTrialUnlocking] = useState(false);
    /** Остання сфокусована картка — ціль для Ctrl+V навіть поза input (B7). */
    const pasteTargetIdRef = useRef<string | null>(null);
    const draftCardsRef = useRef(draftCards);
    draftCardsRef.current = draftCards;

    const addZone = () => {
        if (zoneLabels.length < 4) {
            setZoneLabels([...zoneLabels, '']);
        }
    };

    const removeZone = (index: number) => {
        if (zoneLabels.length > 1) {
            setZoneLabels(zoneLabels.filter((_, i) => i !== index));
        }
    };

    const updateZoneLabel = (index: number, value: string) => {
        const updated = [...zoneLabels];
        updated[index] = value;
        setZoneLabels(updated);
    };

    const addDraftCard = () => {
        if (draftCards.length >= MAX_CARDS) {
            alert(`Максимум ${MAX_CARDS} карток.`);
            return;
        }
        setDraftCards([...draftCards, { id: `d-${Date.now()}`, text: '' }]);
    };

    const removeDraftCard = (id: string) => {
        if (draftCards.length > 1) {
            setDraftCards(draftCards.filter((c) => c.id !== id));
        }
    };

    const updateDraftText = (id: string, text: string) => {
        setDraftCards((prev) => prev.map((c) => (c.id === id ? { ...c, text } : c)));
    };

    const handleImageAttach = async (id: string, file: File) => {
        setDraftCards((prev) => prev.map((c) => (c.id === id ? { ...c, uploading: true } : c)));
        const url = await uploadCardImage(file);
        setDraftCards((prev) =>
            prev.map((c) => (c.id === id ? { ...c, imageUrl: url || c.imageUrl, uploading: false } : c))
        );
    };
    const handleImageAttachRef = useRef(handleImageAttach);
    handleImageAttachRef.current = handleImageAttach;

    const removeCardImage = (id: string) => {
        setDraftCards((prev) => prev.map((c) => (c.id === id ? { ...c, imageUrl: undefined } : c)));
    };

    // Ctrl+V зі скріншотом працює на рівні вікна в режимі карток (не лише focused input)
    useEffect(() => {
        if (inputMode !== 'cards' || createdUrl) return;

        const onPaste = (e: ClipboardEvent) => {
            const file = imageFileFromClipboardEvent(e);
            if (!file) return;

            const cards = draftCardsRef.current;
            const targetId =
                pasteTargetIdRef.current && cards.some((c) => c.id === pasteTargetIdRef.current)
                    ? pasteTargetIdRef.current
                    : cards.find((c) => !c.imageUrl)?.id ?? cards[cards.length - 1]?.id;

            if (!targetId) return;
            e.preventDefault();
            void handleImageAttachRef.current(targetId, file);
        };

        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [inputMode, createdUrl]);

    const handleTrialUnlock = async () => {
        if (!onUnlockWithCode || !trialCode.trim()) return;
        setTrialUnlocking(true);
        setTrialCodeError('');
        const ok = await onUnlockWithCode(trialCode.trim());
        setTrialUnlocking(false);
        if (!ok) setTrialCodeError('Невірний або неактивний код');
    };

    const handleCreate = async () => {
        if (isTrial) return;

        let validDrafts: DraftCard[] = [];

        if (inputMode === 'cards') {
            validDrafts = draftCards.filter((c) => c.text.trim().length > 0 || c.imageUrl);
        } else {
            validDrafts = bulkText
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line.length > 0)
                .map((text, idx) => ({ id: `b-${Date.now()}-${idx}`, text }));
        }

        if (validDrafts.length === 0) {
            alert('Додайте хоча б одну картку з текстом або фото!');
            return;
        }

        if (validDrafts.length > MAX_CARDS) {
            alert(`Максимум ${MAX_CARDS} карток. Зараз: ${validDrafts.length}.`);
            return;
        }

        setLoading(true);
        const newRoomId = generateRoomId();
        const editorSecret = createEditorSecret(newRoomId);

        const zones: Zone[] = zoneLabels.map((label, idx) => ({
            id: `z-${idx + 1}`,
            label: label.trim(),
        }));

        const cards = layoutCards(validDrafts);

        const { error } = await supabase.from('rooms').insert({
            id: newRoomId,
            theme: activeTheme.id,
            zones,
            cards,
            editor_token: editorSecret,
        });

        setLoading(false);

        if (error) {
            alert('Помилка створення кімнати: ' + error.message);
            return;
        }

        setCopyError(null);
        setCopied(null);
        setCreatedUrl(buildPlayUrl(newRoomId));
        setEditorUrl(buildEditorUrl(newRoomId, editorSecret));
    };

    const handleCopy = async (which: 'play' | 'editor') => {
        const url = which === 'play' ? createdUrl : editorUrl;
        if (!url) return;
        setCopyError(null);
        const ok = await copyTextToClipboard(url);
        if (ok) {
            setCopied(which);
            setTimeout(() => setCopied(null), 2000);
        } else {
            setCopyError('Не вдалося скопіювати. Виділіть посилання вручну (Ctrl+C).');
        }
    };

    const [debouncedZones, setDebouncedZones] = useState<Zone[]>(() =>
        zoneLabels.map((label, idx) => ({
            id: `preview-z-${idx}`,
            label: label.trim() || `Зона ${idx + 1}`,
        }))
    );
    const [debouncedCards, setDebouncedCards] = useState<Card[]>([]);
    const [, startTransition] = useTransition();

    useEffect(() => {
        const timer = setTimeout(() => {
            startTransition(() => {
                setDebouncedZones(
                    zoneLabels.map((label, idx) => ({
                        id: `preview-z-${idx}`,
                        label: label.trim() || `Зона ${idx + 1}`,
                    }))
                );

                const drafts: DraftCard[] =
                    inputMode === 'cards'
                        ? draftCards.filter((c) => c.text.trim().length > 0 || c.imageUrl)
                        : bulkText
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .map((text, i) => ({ id: `preview-b-${i}`, text }));

                setDebouncedCards(layoutCards(drafts));
            });
        }, 300);

        return () => clearTimeout(timer);
    }, [zoneLabels, draftCards, bulkText, inputMode]);

    return (
        <div
            style={{
                minHeight: '100vh',
                overflowY: 'auto',
                background: '#f8fafc',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'flex-start',
                gap: 24,
                flexWrap: 'wrap',
                padding: '32px 16px',
            }}
        >
            <div
                style={{
                    width: '100%',
                    maxWidth: 540,
                    background: '#fff',
                    padding: 28,
                    borderRadius: 16,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
                }}
            >
                {onBack && (
                    <button
                        type="button"
                        onClick={onBack}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: '#64748b',
                            fontSize: 13,
                            fontWeight: 600,
                            padding: 0,
                            marginBottom: 12,
                            cursor: 'pointer',
                        }}
                    >
                        ← Назад до бібліотеки
                    </button>
                )}
                <h2 style={{ marginBottom: 6, color: '#0f172a' }}>{activeTheme.title}</h2>
                <p style={{ marginBottom: 16, color: '#64748b', fontSize: 14 }}>
                    {activeTheme.subtitle} У будь-яку картку можна вставити скріншот через <b>Ctrl+V</b>.
                </p>

                {isTrial && (
                    <div
                        style={{
                            marginBottom: 22,
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            fontSize: 13,
                            color: '#1e40af',
                            lineHeight: 1.45,
                        }}
                    >
                        <b>Демо-режим.</b> Змініть зони й картки праворуч — побачите, як виглядатиме
                        сцена. Щоб створити гру для учнів у Miro, введіть код доступу нижче.
                    </div>
                )}

                {/* Зони */}
                <div style={{ marginBottom: 22 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <label style={{ fontWeight: 600, fontSize: 14, color: '#334155' }}>
                            Цільові зони ({zoneLabels.length}/4):
                        </label>
                        {zoneLabels.length < 4 && (
                            <button
                                type="button"
                                onClick={addZone}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#2563eb',
                                    fontWeight: 600,
                                    fontSize: 13,
                                }}
                            >
                                + Додати зону
                            </button>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {zoneLabels.map((label, index) => (
                            <div key={index} style={{ display: 'flex', gap: 8 }}>
                                <input
                                    type="text"
                                    value={label}
                                    onChange={(e) => updateZoneLabel(index, e.target.value)}
                                    placeholder={`Назва зони ${index + 1} (необов'язково)`}
                                    style={{
                                        flex: 1,
                                        padding: '8px 12px',
                                        borderRadius: 8,
                                        border: '1px solid #cbd5e1',
                                        fontSize: 14,
                                    }}
                                />
                                {zoneLabels.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => removeZone(index)}
                                        style={{
                                            padding: '0 12px',
                                            borderRadius: 8,
                                            border: '1px solid #fecaca',
                                            background: '#fef2f2',
                                            color: '#dc2626',
                                        }}
                                    >
                                        ✕
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Перемикач режиму карток */}
                <div style={{ marginBottom: 24 }}>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 10,
                        }}
                    >
                        <label style={{ fontWeight: 600, fontSize: 14, color: '#334155' }}>Картки:</label>
                        <div style={{ display: 'flex', gap: 6, background: '#f1f5f9', padding: 3, borderRadius: 8 }}>
                            <button
                                type="button"
                                onClick={() => setInputMode('cards')}
                                style={{
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    border: 'none',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    background: inputMode === 'cards' ? '#fff' : 'transparent',
                                    boxShadow: inputMode === 'cards' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                                }}
                            >
                                З фото / поштучно
                            </button>
                            <button
                                type="button"
                                onClick={() => setInputMode('bulk')}
                                style={{
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    border: 'none',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    background: inputMode === 'bulk' ? '#fff' : 'transparent',
                                    boxShadow: inputMode === 'bulk' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                                }}
                            >
                                Швидкий список тексту
                            </button>
                        </div>
                    </div>

                    {inputMode === 'cards' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {draftCards.map((card, idx) => (
                                <div
                                    key={card.id}
                                    style={{
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 10,
                                        padding: 10,
                                        background: '#f8fafc',
                                    }}
                                >
                                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                        <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', width: 18 }}>
                                            {idx + 1}.
                                        </span>
                                        <input
                                            type="text"
                                            value={card.text}
                                            onChange={(e) => updateDraftText(card.id, e.target.value)}
                                            onFocus={() => {
                                                pasteTargetIdRef.current = card.id;
                                            }}
                                            placeholder="Текст або Ctrl+V для вставки скріншота..."
                                            style={{
                                                flex: 1,
                                                padding: '7px 10px',
                                                borderRadius: 6,
                                                border: '1px solid #cbd5e1',
                                                background: '#fff',
                                                fontSize: 14,
                                            }}
                                        />
                                        <label
                                            title="Завантажити фото"
                                            style={{
                                                padding: '6px 10px',
                                                borderRadius: 6,
                                                border: '1px solid #cbd5e1',
                                                background: '#fff',
                                                cursor: 'pointer',
                                                fontSize: 14,
                                            }}
                                        >
                                            📷
                                            <input
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp,image/gif"
                                                hidden
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) handleImageAttach(card.id, file);
                                                }}
                                            />
                                        </label>
                                        {draftCards.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => removeDraftCard(card.id)}
                                                style={{
                                                    padding: '6px 9px',
                                                    borderRadius: 6,
                                                    border: '1px solid #fecaca',
                                                    background: '#fef2f2',
                                                    color: '#dc2626',
                                                    fontSize: 12,
                                                }}
                                            >
                                                ✕
                                            </button>
                                        )}
                                    </div>

                                    {card.uploading && (
                                        <div style={{ fontSize: 12, color: '#2563eb', marginTop: 6, marginLeft: 26 }}>
                                            Завантаження фото...
                                        </div>
                                    )}

                                    {card.imageUrl && (
                                        <div
                                            style={{
                                                marginTop: 8,
                                                marginLeft: 26,
                                                position: 'relative',
                                                display: 'inline-block',
                                            }}
                                        >
                                            <img
                                                src={card.imageUrl}
                                                alt=""
                                                style={{
                                                    maxHeight: 90,
                                                    borderRadius: 6,
                                                    border: '1px solid #cbd5e1',
                                                }}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => removeCardImage(card.id)}
                                                style={{
                                                    position: 'absolute',
                                                    top: -6,
                                                    right: -6,
                                                    width: 20,
                                                    height: 20,
                                                    borderRadius: '50%',
                                                    border: 'none',
                                                    background: '#ef4444',
                                                    color: '#fff',
                                                    fontSize: 11,
                                                    lineHeight: 1,
                                                }}
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}

                            {draftCards.length < MAX_CARDS ? (
                                <button
                                    type="button"
                                    onClick={addDraftCard}
                                    style={{
                                        padding: '8px',
                                        borderRadius: 8,
                                        border: '1px dashed #94a3b8',
                                        background: '#fff',
                                        color: '#475569',
                                        fontWeight: 600,
                                        fontSize: 13,
                                    }}
                                >
                                    + Додати ще картку ({draftCards.length}/{MAX_CARDS})
                                </button>
                            ) : (
                                <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                                    Ліміт {MAX_CARDS} карток
                                </div>
                            )}
                        </div>
                    ) : (
                        <textarea
                            rows={7}
                            value={bulkText}
                            onChange={(e) => setBulkText(e.target.value)}
                            placeholder={"2 + 2 = 4\n5 × 5 = 30\nСтолиця України — Київ\nВода кипить при 100 °C"}
                            style={{
                                width: '100%',
                                padding: 12,
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                fontSize: 14,
                                resize: 'vertical',
                            }}
                        />
                    )}
                </div>

                {/* Створення / демо-розблокування / результат */}
                {isTrial ? (
                    <div
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            padding: 14,
                            borderRadius: 12,
                            background: '#fff7ed',
                            border: '1px solid #fed7aa',
                        }}
                    >
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#9a3412' }}>
                            Сподобалось? Введіть код, щоб створити гру для учнів
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <input
                                type="text"
                                value={trialCode}
                                onChange={(e) => {
                                    setTrialCode(e.target.value);
                                    setTrialCodeError('');
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') void handleTrialUnlock();
                                }}
                                placeholder="Код доступу"
                                style={{
                                    flex: 1,
                                    padding: '10px 12px',
                                    borderRadius: 8,
                                    border: '1px solid #fdba74',
                                    fontSize: 14,
                                    background: '#fff',
                                }}
                            />
                            <button
                                type="button"
                                disabled={trialUnlocking || !trialCode.trim()}
                                onClick={() => void handleTrialUnlock()}
                                style={{
                                    padding: '10px 14px',
                                    borderRadius: 8,
                                    border: 'none',
                                    background: '#ea580c',
                                    color: '#fff',
                                    fontWeight: 700,
                                    fontSize: 13,
                                    cursor: trialUnlocking ? 'wait' : 'pointer',
                                    opacity: !trialCode.trim() ? 0.6 : 1,
                                }}
                            >
                                {trialUnlocking ? '...' : 'Розблокувати'}
                            </button>
                        </div>
                        {trialCodeError && (
                            <div style={{ fontSize: 12, color: '#dc2626' }}>{trialCodeError}</div>
                        )}
                    </div>
                ) : !createdUrl ? (
                    <button
                        onClick={handleCreate}
                        disabled={loading}
                        style={{
                            width: '100%',
                            padding: '12px 16px',
                            borderRadius: 10,
                            border: 'none',
                            background: '#f97316',
                            color: '#fff',
                            fontWeight: 'bold',
                            fontSize: 15,
                            cursor: loading ? 'wait' : 'pointer',
                        }}
                    >
                        {loading ? 'Створюємо...' : 'Створити гру для Miro'}
                    </button>
                ) : (
                    <div
                        style={{
                            background: '#f0fdf4',
                            border: '1px solid #bbf7d0',
                            padding: 16,
                            borderRadius: 12,
                        }}
                    >
                        <div style={{ fontWeight: 600, color: '#166534', marginBottom: 8, fontSize: 14 }}>
                            Готово! Як додати гру на дошку Miro:
                        </div>
                        <ol
                            style={{
                                margin: '0 0 12px 18px',
                                padding: 0,
                                fontSize: 13,
                                color: '#15803d',
                                lineHeight: 1.5,
                            }}
                        >
                            <li>Скопіюйте <strong>посилання для учнів</strong> і вставте в Miro (`Ctrl+V` або <strong>+ → Embed</strong>).</li>
                            <li>Розтягніть Embed — стан зберігатиметься автоматично.</li>
                            <li>Збережіть <strong>посилання редактора</strong> лише собі (кнопки «Редагувати» / «Скинути»).</li>
                        </ol>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#166534', marginBottom: 4 }}>
                            Для учнів (у Miro Embed):
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                            <input
                                type="text"
                                readOnly
                                value={createdUrl}
                                onFocus={(e) => e.target.select()}
                                style={{
                                    flex: 1,
                                    padding: '8px 10px',
                                    borderRadius: 6,
                                    border: '1px solid #86efac',
                                    fontSize: 13,
                                    background: '#fff',
                                }}
                            />
                            <button
                                onClick={() => void handleCopy('play')}
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: 6,
                                    border: 'none',
                                    background: '#16a34a',
                                    color: '#fff',
                                    fontWeight: 600,
                                    fontSize: 13,
                                }}
                            >
                                {copied === 'play' ? 'Скопійовано!' : 'Копіювати'}
                            </button>
                        </div>
                        {editorUrl && (
                            <>
                                <div style={{ fontSize: 12, fontWeight: 600, color: '#166534', marginBottom: 4 }}>
                                    Для вас (редактор):
                                </div>
                                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                                    <input
                                        type="text"
                                        readOnly
                                        value={editorUrl}
                                        onFocus={(e) => e.target.select()}
                                        style={{
                                            flex: 1,
                                            padding: '8px 10px',
                                            borderRadius: 6,
                                            border: '1px solid #86efac',
                                            fontSize: 13,
                                            background: '#fff',
                                        }}
                                    />
                                    <button
                                        onClick={() => void handleCopy('editor')}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: 6,
                                            border: 'none',
                                            background: '#15803d',
                                            color: '#fff',
                                            fontWeight: 600,
                                            fontSize: 13,
                                        }}
                                    >
                                        {copied === 'editor' ? 'Скопійовано!' : 'Копіювати'}
                                    </button>
                                </div>
                            </>
                        )}
                        {copyError && (
                            <div style={{ fontSize: 12, color: '#b91c1c', marginBottom: 8 }}>{copyError}</div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <a href={createdUrl} style={{ color: '#15803d', fontWeight: 600 }}>
                                Відкрити гру →
                            </a>
                            <button
                                onClick={() => {
                                    setCreatedUrl(null);
                                    setEditorUrl(null);
                                }}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#64748b',
                                    textDecoration: 'underline',
                                }}
                            >
                                Створити ще одну
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Live 3D Preview */}
            <div
                style={{
                    width: '100%',
                    maxWidth: 560,
                    background: '#fff',
                    padding: 16,
                    borderRadius: 16,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
                    position: 'sticky',
                    top: 24,
                }}
            >
                <div
                    style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#475569',
                        marginBottom: 10,
                    }}
                >
                    {isTrial ? '🎮 Демо: потягніть картки' : '👁️ Попередній перегляд (3D)'}
                </div>
                <div
                    style={{
                        height: 440,
                        borderRadius: 12,
                        overflow: 'hidden',
                        border: '1px solid #e2e8f0',
                    }}
                >
                    <GameCanvas
                        key="preview-canvas"
                        theme={activeTheme}
                        zones={debouncedZones}
                        cards={debouncedCards}
                        isPreview={!isTrial}
                        onCardMove={(id, x, y) =>
                            setDebouncedCards((prev) =>
                                prev.map((c) => (c.id === id ? { ...c, x, y } : c))
                            )
                        }
                        onCardDrop={() => {}}
                        onCardToggleOpen={(id) =>
                            setDebouncedCards((prev) =>
                                prev.map((c) =>
                                    c.id === id ? { ...c, isOpen: !c.isOpen } : c
                                )
                            )
                        }
                    />
                </div>
            </div>
        </div>
    );
}
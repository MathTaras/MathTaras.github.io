import { useEffect, useRef, useState } from 'react';
import type { Card, DraftCard, Zone } from '../types';
import { layoutCardsAvoiding } from '../boardCoords';
import { imageFileFromClipboardEvent } from '../clipboard';
import { MAX_CARDS } from '../limits';
import { uploadCardImage } from '../supabase';

type EditModalProps = {
    zones: Zone[];
    cards: Card[];
    onClose: () => void;
    onSave: (updatedZones: Zone[], updatedCards: Card[]) => Promise<void>;
};

export function EditModal({ zones, cards, onClose, onSave }: EditModalProps) {
    const [editZones, setEditZones] = useState<string[]>(zones.map((z) => z.label));
    const [editDrafts, setEditDrafts] = useState<DraftCard[]>(
        cards.map((c) => ({ id: c.id, text: c.text, imageUrl: c.imageUrl }))
    );
    const pasteTargetIdRef = useRef<string | null>(null);
    const editDraftsRef = useRef(editDrafts);
    editDraftsRef.current = editDrafts;

    const addEditZone = () => {
        if (editZones.length < 4) {
            setEditZones([...editZones, '']);
        }
    };

    const removeEditZone = (index: number) => {
        if (editZones.length > 1) {
            setEditZones(editZones.filter((_, i) => i !== index));
        }
    };

    const handleImageAttach = async (id: string, file: File) => {
        setEditDrafts((prev) => prev.map((c) => (c.id === id ? { ...c, uploading: true } : c)));
        const url = await uploadCardImage(file);
        setEditDrafts((prev) =>
            prev.map((c) => (c.id === id ? { ...c, imageUrl: url || c.imageUrl, uploading: false } : c))
        );
    };
    const handleImageAttachRef = useRef(handleImageAttach);
    handleImageAttachRef.current = handleImageAttach;

    // Ctrl+V зі скріншотом на рівні вікна (не лише focused input) — B7
    useEffect(() => {
        const onPaste = (e: ClipboardEvent) => {
            const file = imageFileFromClipboardEvent(e);
            if (!file) return;

            const drafts = editDraftsRef.current;
            const targetId =
                pasteTargetIdRef.current && drafts.some((d) => d.id === pasteTargetIdRef.current)
                    ? pasteTargetIdRef.current
                    : drafts.find((d) => !d.imageUrl)?.id ?? drafts[drafts.length - 1]?.id;

            if (!targetId) return;
            e.preventDefault();
            void handleImageAttachRef.current(targetId, file);
        };

        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, []);

    const handleSave = async () => {
        const validDrafts = editDrafts.filter((d) => d.text.trim().length > 0 || d.imageUrl);
        if (validDrafts.length === 0) return;

        const updatedZones: Zone[] = editZones.map((label, idx) => ({
            id: `z-${idx + 1}`,
            label: label.trim(),
        }));

        // Існуючі — старі координати; нові — слоти без накладання (B12)
        const kept: Card[] = [];
        const brandNew: DraftCard[] = [];
        for (const draft of validDrafts) {
            const existing = cards.find((c) => c.id === draft.id);
            if (existing) {
                kept.push({ ...existing, text: draft.text.trim(), imageUrl: draft.imageUrl });
            } else {
                brandNew.push(draft);
            }
        }
        const placedNew = layoutCardsAvoiding(
            brandNew,
            kept.map((c) => ({ x: c.x, y: c.y }))
        );
        const updatedCards: Card[] = [...kept, ...placedNew];

        await onSave(updatedZones, updatedCards);
    };

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.5)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                zIndex: 100,
                padding: 16,
            }}
        >
            <div
                style={{
                    background: '#fff',
                    padding: 24,
                    borderRadius: 16,
                    width: '100%',
                    maxWidth: 500,
                    maxHeight: '85vh',
                    overflowY: 'auto',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
                }}
            >
                <h3 style={{ marginBottom: 16 }}>Редагувати завдання</h3>

                {/* Редагування зон */}
                <div style={{ marginBottom: 16 }}>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 8,
                        }}
                    >
                        <label style={{ fontSize: 13, fontWeight: 600 }}>
                            Цільові зони ({editZones.length}/4, назви необов'язкові):
                        </label>
                        {editZones.length < 4 && (
                            <button
                                type="button"
                                onClick={addEditZone}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#2563eb',
                                    fontWeight: 600,
                                    fontSize: 12,
                                }}
                            >
                                + Додати зону
                            </button>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {editZones.map((label, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: 6 }}>
                                <input
                                    value={label}
                                    placeholder={`Назва зони ${idx + 1} (необов'язково)`}
                                    onChange={(e) => {
                                        const copy = [...editZones];
                                        copy[idx] = e.target.value;
                                        setEditZones(copy);
                                    }}
                                    style={{
                                        flex: 1,
                                        padding: '6px 10px',
                                        borderRadius: 6,
                                        border: '1px solid #cbd5e1',
                                        fontSize: 13,
                                    }}
                                />
                                {editZones.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => removeEditZone(idx)}
                                        style={{
                                            padding: '0 10px',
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
                        ))}
                    </div>
                </div>

                {/* Редагування карток */}
                <div style={{ marginBottom: 18 }}>
                    <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                        Картки (підтримують Ctrl+V для скріншотів):
                    </label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {editDrafts.map((draft) => (
                            <div
                                key={draft.id}
                                style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 8,
                                    padding: 8,
                                    background: '#f8fafc',
                                }}
                            >
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <input
                                        value={draft.text}
                                        placeholder="Текст або Ctrl+V фото..."
                                        onFocus={() => {
                                            pasteTargetIdRef.current = draft.id;
                                        }}
                                        onChange={(e) =>
                                            setEditDrafts((prev) =>
                                                prev.map((d) => (d.id === draft.id ? { ...d, text: e.target.value } : d))
                                            )
                                        }
                                        style={{
                                            flex: 1,
                                            padding: '6px 8px',
                                            borderRadius: 6,
                                            border: '1px solid #cbd5e1',
                                            background: '#fff',
                                            fontSize: 13,
                                        }}
                                    />
                                    <label
                                        style={{
                                            padding: '5px 8px',
                                            borderRadius: 6,
                                            border: '1px solid #cbd5e1',
                                            background: '#fff',
                                            cursor: 'pointer',
                                            fontSize: 13,
                                        }}
                                    >
                                        📷
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp,image/gif"
                                            hidden
                                            onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                if (f) handleImageAttach(draft.id, f);
                                            }}
                                        />
                                    </label>
                                    {editDrafts.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setEditDrafts((prev) => prev.filter((d) => d.id !== draft.id))
                                            }
                                            style={{
                                                padding: '5px 8px',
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

                                {draft.imageUrl && (
                                    <div style={{ marginTop: 6, position: 'relative', display: 'inline-block' }}>
                                        <img src={draft.imageUrl} alt="" style={{ maxHeight: 70, borderRadius: 4 }} />
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setEditDrafts((prev) =>
                                                    prev.map((d) => (d.id === draft.id ? { ...d, imageUrl: undefined } : d))
                                                )
                                            }
                                            style={{
                                                position: 'absolute',
                                                top: -5,
                                                right: -5,
                                                width: 18,
                                                height: 18,
                                                borderRadius: '50%',
                                                border: 'none',
                                                background: '#ef4444',
                                                color: '#fff',
                                                fontSize: 10,
                                            }}
                                        >
                                            ✕
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}

                        {editDrafts.length < MAX_CARDS ? (
                            <button
                                type="button"
                                onClick={() => setEditDrafts([...editDrafts, { id: `c-${Date.now()}`, text: '' }])}
                                style={{
                                    padding: '6px',
                                    borderRadius: 6,
                                    border: '1px dashed #94a3b8',
                                    background: '#fff',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    color: '#475569',
                                }}
                            >
                                + Додати картку ({editDrafts.length}/{MAX_CARDS})
                            </button>
                        ) : (
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                                Досягнуто ліміт {MAX_CARDS} карток
                            </div>
                        )}
                    </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                        onClick={onClose}
                        style={{
                            padding: '8px 14px',
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                        }}
                    >
                        Скасувати
                    </button>
                    <button
                        onClick={handleSave}
                        style={{
                            padding: '8px 16px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#f97316',
                            color: '#fff',
                            fontWeight: 600,
                        }}
                    >
                        Зберегти зміни
                    </button>
                </div>
            </div>
        </div>
    );
}

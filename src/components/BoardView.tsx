import { useEffect, useRef, useState } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import type { Card, ThemeId, Zone } from '../types';
import { clampCardXY } from '../boardCoords';
import { canEditRoom, resolveEditorSecret } from '../editorAccess';
import { editorUpdateRoom, playPatchCards, supabase } from '../supabase';
import { resolveTheme } from '../themes';
import { GameCanvas } from './GameCanvas';
import { EditModal } from './EditModal';

export function BoardView({ roomId }: { roomId: string }) {
    const [themeId, setThemeId] = useState<ThemeId | null>(null);
    const [zones, setZones] = useState<Zone[]>([]);
    const [cards, setCards] = useState<Card[]>([]);
    const [isEditing, setIsEditing] = useState(false);
    const [loadState, setLoadState] = useState<'loading' | 'ready' | 'not_found' | 'error'>('loading');
    const [isEditor, setIsEditor] = useState(() => canEditRoom(roomId));

    const channelRef = useRef<RealtimeChannel | null>(null);
    const lastBroadcastRef = useRef<number>(0);
    const lastReactMoveRef = useRef<number>(0);
    const cardsRef = useRef<Card[]>([]);
    const isDraggingRef = useRef<boolean>(false);

    // Не затирати cardsRef під час drag застарілим React state (throttle)
    if (!isDraggingRef.current) {
        cardsRef.current = cards;
    }

    useEffect(() => {
        setIsEditor(canEditRoom(roomId));
        setLoadState('loading');

        supabase
            .from('rooms')
            .select('theme, zones, cards')
            .eq('id', roomId)
            .maybeSingle()
            .then(({ data, error }) => {
                if (error) {
                    setLoadState('error');
                    return;
                }
                if (!data) {
                    setLoadState('not_found');
                    return;
                }
                if (data.theme) setThemeId(data.theme as ThemeId);
                setZones(data.zones || []);
                setCards(data.cards || []);
                setLoadState('ready');
            });

        const channel = supabase
            .channel(`room-${roomId}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
                (payload) => {
                    if (isDraggingRef.current) return;
                    if (payload.new.theme) setThemeId(payload.new.theme as ThemeId);
                    if (payload.new.zones) setZones(payload.new.zones);
                    if (payload.new.cards) setCards(payload.new.cards);
                }
            )
            .on('broadcast', { event: 'card_move' }, ({ payload }) => {
                // Чужий broadcast під час локального drag — дьоргання
                if (isDraggingRef.current) return;
                setCards((prev) =>
                    prev.map((c) => (c.id === payload.id ? { ...c, x: payload.x, y: payload.y } : c))
                );
            })
            .subscribe();

        channelRef.current = channel;

        return () => {
            supabase.removeChannel(channel);
        };
    }, [roomId]);

    const handleCardMove = (id: string, newX: number, newY: number) => {
        isDraggingRef.current = true;
        // Ref завжди свіжий для drop/broadcast; React — throttled (візуал іде через dragLiveRef)
        cardsRef.current = cardsRef.current.map((c) =>
            c.id === id ? { ...c, x: newX, y: newY } : c
        );

        const now = Date.now();
        if (now - lastReactMoveRef.current > 80) {
            lastReactMoveRef.current = now;
            setCards(cardsRef.current);
        }

        if (now - lastBroadcastRef.current > 40) {
            lastBroadcastRef.current = now;
            channelRef.current?.send({
                type: 'broadcast',
                event: 'card_move',
                payload: { id, x: newX, y: newY },
            });
        }
    };

    const handleCardDrop = async () => {
        // Фінальна позиція з ref (могла не встигнути в throttled setState)
        const snapshot = cardsRef.current;
        isDraggingRef.current = false;
        setCards(snapshot);
        const err = await playPatchCards(roomId, snapshot);
        if (err) alert('Не вдалося зберегти позицію: ' + err);
    };

    const handleCardToggleOpen = async (id: string) => {
        const updated = cardsRef.current.map((c) =>
            c.id === id ? { ...c, isOpen: !c.isOpen } : c
        );
        cardsRef.current = updated;
        setCards(updated);
        const err = await playPatchCards(roomId, updated);
        if (err) alert('Не вдалося зберегти стан картки: ' + err);
    };

    const handleReset = async () => {
        const token = resolveEditorSecret(roomId);
        if (!token) {
            alert('Потрібне посилання редактора, щоб скинути позиції.');
            return;
        }
        // Clamp initialXY: старі кімнати могли мати layout поза межами (B4)
        const resetCards = cards.map((c) => {
            const pos = clampCardXY(c.initialX, c.initialY);
            return {
                ...c,
                x: pos.x,
                y: pos.y,
                initialX: pos.x,
                initialY: pos.y,
                isOpen: false,
            };
        });
        setCards(resetCards);
        cardsRef.current = resetCards;
        const err = await editorUpdateRoom(roomId, token, zones, resetCards);
        if (err) alert('Не вдалося скинути: ' + err);
    };

    const handleSaveEdit = async (updatedZones: Zone[], updatedCards: Card[]) => {
        const token = resolveEditorSecret(roomId);
        if (!token) {
            alert('Потрібне посилання редактора, щоб зберегти зміни.');
            return;
        }

        const err = await editorUpdateRoom(roomId, token, updatedZones, updatedCards);
        if (err) {
            alert('Не вдалося зберегти зміни: ' + err);
            return;
        }

        setZones(updatedZones);
        setCards(updatedCards);
        cardsRef.current = updatedCards;
        setIsEditing(false);
    };

    if (loadState === 'loading' || (loadState === 'ready' && !themeId)) {
        return (
            <div
                style={{
                    width: '100vw',
                    height: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: 'system-ui, sans-serif',
                    color: '#64748b',
                    fontSize: 15,
                }}
            >
                Завантаження сцени...
            </div>
        );
    }

    if (loadState === 'not_found' || loadState === 'error') {
        return (
            <div
                style={{
                    width: '100vw',
                    height: '100vh',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    fontFamily: 'system-ui, sans-serif',
                    color: '#334155',
                    padding: 24,
                    textAlign: 'center',
                }}
            >
                <div style={{ fontSize: 18, fontWeight: 700 }}>
                    {loadState === 'not_found' ? 'Кімнату не знайдено' : 'Не вдалося завантажити кімнату'}
                </div>
                <div style={{ fontSize: 14, color: '#64748b', maxWidth: 360 }}>
                    Перевірте посилання (`?room=…`) або створіть нову гру в каталозі.
                </div>
            </div>
        );
    }

    const activeTheme = resolveTheme(themeId!);

    return (
        <div style={{ width: '100vw', height: '100vh', position: 'relative', overflow: 'hidden' }}>
            {/* Верхня панель */}
            <div
                style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    zIndex: 20,
                    padding: '12px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    pointerEvents: 'none',
                }}
            >
                <span
                    style={{
                        color: '#334155',
                        fontSize: 13,
                        background: 'rgba(255,255,255,0.85)',
                        padding: '4px 10px',
                        borderRadius: 8,
                        pointerEvents: 'auto',
                    }}
                >
                    Кімната: <b>{roomId}</b>
                </span>
                {isEditor && (
                    <div style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}>
                        <button
                            onClick={() => setIsEditing(true)}
                            style={{
                                padding: '6px 12px',
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                                fontSize: 13,
                                fontWeight: 600,
                                color: '#334155',
                            }}
                        >
                            ✎ Редагувати
                        </button>
                        <button
                            onClick={handleReset}
                            style={{
                                padding: '6px 12px',
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                                fontSize: 13,
                                fontWeight: 600,
                                color: '#334155',
                            }}
                        >
                            ↺ Скинути позиції
                        </button>
                    </div>
                )}
            </div>

            {/* Універсальний 3D-рушій із підключеною темою */}
            <GameCanvas
                theme={activeTheme}
                zones={zones}
                cards={cards}
                onCardMove={handleCardMove}
                onCardDrop={handleCardDrop}
                onCardToggleOpen={handleCardToggleOpen}
            />

            {/* Модалка редагування */}
            {isEditor && isEditing && (
                <EditModal
                    zones={zones}
                    cards={cards}
                    onClose={() => setIsEditing(false)}
                    onSave={handleSaveEdit}
                />
            )}
        </div>
    );
}
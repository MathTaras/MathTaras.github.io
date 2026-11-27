import { useEffect, useRef, useState } from 'react';
import { createClient, RealtimeChannel } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

type Zone = {
  id: string;
  label: string;
};

type Card = {
  id: string;
  text: string;
  imageUrl?: string;
  x: number;
  y: number;
  initialX: number;
  initialY: number;
};

type DraftCard = {
  id: string;
  text: string;
  imageUrl?: string;
  uploading?: boolean;
};

function layoutCards(drafts: DraftCard[]): Card[] {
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

function generateRoomId(): string {
  return Math.random().toString(36).substring(2, 10);
}

async function uploadCardImage(file: File): Promise<string | null> {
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

export default function App() {
  const roomId = new URLSearchParams(window.location.search).get('room');

  if (!roomId) {
    return <CreatorView />;
  }

  return <BoardView roomId={roomId} />;
}

// ==========================================
// 1. КОНСТРУКТОР («ПУСТИШКА» З ПІДТРИМКОЮ ФОТО)
// ==========================================
function CreatorView() {
  const [zoneLabels, setZoneLabels] = useState<string[]>(['Правда', 'Брехня']);
  const [inputMode, setInputMode] = useState<'cards' | 'bulk'>('cards');
  const [draftCards, setDraftCards] = useState<DraftCard[]>([
    { id: 'd-1', text: '2 + 2 = 4' },
    { id: 'd-2', text: '5 × 5 = 30' },
  ]);
  const [bulkText, setBulkText] = useState<string>('2 + 2 = 4\n5 × 5 = 30\n10 : 2 = 5');
  const [loading, setLoading] = useState(false);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  const handlePasteInCard = async (e: React.ClipboardEvent, id: string) => {
    const items = e.clipboardData.items;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await handleImageAttach(id, file);
        break;
      }
    }
  };

  const removeCardImage = (id: string) => {
    setDraftCards((prev) => prev.map((c) => (c.id === id ? { ...c, imageUrl: undefined } : c)));
  };

  const handleCreate = async () => {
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

    setLoading(true);
    const newRoomId = generateRoomId();

    const zones: Zone[] = zoneLabels.map((label, idx) => ({
      id: `z-${idx + 1}`,
      label: label.trim(),
    }));

    const cards = layoutCards(validDrafts);

    const { error } = await supabase.from('rooms').insert({
      id: newRoomId,
      zones,
      cards,
    });

    setLoading(false);

    if (error) {
      alert('Помилка створення кімнати: ' + error.message);
      return;
    }

    const baseUrl = window.location.origin + window.location.pathname;
    setCreatedUrl(`${baseUrl}?room=${newRoomId}`);
  };

  const handleCopy = () => {
    if (!createdUrl) return;
    navigator.clipboard.writeText(createdUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      style={{
        height: '100vh',
        overflowY: 'auto',
        background: '#f8fafc',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: '32px 16px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 580,
          background: '#fff',
          padding: 28,
          borderRadius: 16,
          boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
        }}
      >
        <h2 style={{ marginBottom: 6, color: '#0f172a' }}>Конструктор перетягувалки</h2>
        <p style={{ marginBottom: 22, color: '#64748b', fontSize: 14 }}>
          Налаштуйте зони (1–4) та додайте картки. У будь-яку картку можна вставити скріншот через{' '}
          <b>Ctrl+V</b>.
        </p>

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
                      onPaste={(e) => handlePasteInCard(e, card.id)}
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
                        accept="image/*"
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
                + Додати ще картку
              </button>
            </div>
          ) : (
            <textarea
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Кожен рядок — нова текстова картка..."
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

        {/* Створення / результат */}
        {!createdUrl ? (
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
              Готово! Вставте це посилання на дошку Miro (Ctrl+V):
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                type="text"
                readOnly
                value={createdUrl}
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
                onClick={handleCopy}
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
                {copied ? 'Скопійовано!' : 'Копіювати'}
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <a href={createdUrl} style={{ color: '#15803d', fontWeight: 600 }}>
                Відкрити гру →
              </a>
              <button
                onClick={() => setCreatedUrl(null)}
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
    </div>
  );
}

// ==========================================
// 2. ІГРОВА ДОШКА + РЕДАКТОР З ФОТО
// ==========================================
function BoardView({ roomId }: { roomId: string }) {
  const [zones, setZones] = useState<Zone[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isEditing, setIsEditing] = useState(false);

  const [editZones, setEditZones] = useState<string[]>([]);
  const [editDrafts, setEditDrafts] = useState<DraftCard[]>([]);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastBroadcastRef = useRef<number>(0);
  const cardsRef = useRef<Card[]>([]);
  cardsRef.current = cards;

  useEffect(() => {
    supabase
      .from('rooms')
      .select('zones, cards')
      .eq('id', roomId)
      .single()
      .then(({ data }) => {
        if (data) {
          setZones(data.zones || []);
          setCards(data.cards || []);
        }
      });

    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.new.zones) setZones(payload.new.zones);
          if (payload.new.cards) setCards(payload.new.cards);
        }
      )
      .on('broadcast', { event: 'card_move' }, ({ payload }) => {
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, card: Card) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingId(card.id);
    setOffset({ x: e.clientX - card.x, y: e.clientY - card.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId) return;

    const newX = e.clientX - offset.x;
    const newY = e.clientY - offset.y;

    setCards((prev) =>
      prev.map((c) => (c.id === draggingId ? { ...c, x: newX, y: newY } : c))
    );

    const now = Date.now();
    if (now - lastBroadcastRef.current > 40) {
      lastBroadcastRef.current = now;
      channelRef.current?.send({
        type: 'broadcast',
        event: 'card_move',
        payload: { id: draggingId, x: newX, y: newY },
      });
    }
  };

  const handlePointerUp = async () => {
    if (!draggingId) return;
    setDraggingId(null);

    await supabase
      .from('rooms')
      .update({ cards: cardsRef.current, updated_at: new Date().toISOString() })
      .eq('id', roomId);
  };

  const handleReset = async () => {
    const resetCards = cards.map((c) => ({ ...c, x: c.initialX, y: c.initialY }));
    setCards(resetCards);
    await supabase
      .from('rooms')
      .update({ cards: resetCards, updated_at: new Date().toISOString() })
      .eq('id', roomId);
  };

  const openEditor = () => {
    setEditZones(zones.map((z) => z.label));
    setEditDrafts(cards.map((c) => ({ id: c.id, text: c.text, imageUrl: c.imageUrl })));
    setIsEditing(true);
  };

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

  const handleEditImageAttach = async (id: string, file: File) => {
    setEditDrafts((prev) => prev.map((c) => (c.id === id ? { ...c, uploading: true } : c)));
    const url = await uploadCardImage(file);
    setEditDrafts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, imageUrl: url || c.imageUrl, uploading: false } : c))
    );
  };

  const handleEditPaste = async (e: React.ClipboardEvent, id: string) => {
    for (const item of e.clipboardData.items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await handleEditImageAttach(id, file);
        break;
      }
    }
  };

  const saveEditor = async () => {
    const validDrafts = editDrafts.filter((d) => d.text.trim().length > 0 || d.imageUrl);
    if (validDrafts.length === 0) return;

    const updatedZones: Zone[] = editZones.map((label, idx) => ({
      id: `z-${idx + 1}`,
      label: label.trim(),
    }));

    const generatedLayout = layoutCards(validDrafts);
    const updatedCards: Card[] = validDrafts.map((draft, idx) => {
      const existing = cards.find((c) => c.id === draft.id);
      if (existing) {
        return { ...existing, text: draft.text.trim(), imageUrl: draft.imageUrl };
      }
      return generatedLayout[idx];
    });

    setZones(updatedZones);
    setCards(updatedCards);
    setIsEditing(false);

    await supabase
      .from('rooms')
      .update({
        zones: updatedZones,
        cards: updatedCards,
        updated_at: new Date().toISOString(),
      })
      .eq('id', roomId);
  };

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'hidden',
        background: '#f5f6fa',
        userSelect: 'none',
      }}
    >
      {/* Верхня панель */}
      <div
        style={{
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span style={{ color: '#64748b', fontSize: 13 }}>
          Кімната: <b>{roomId}</b>
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={openEditor}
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
      </div>

      {/* Цільові зони знизу */}
      <div
        style={{
          position: 'absolute',
          bottom: 24,
          left: 24,
          right: 24,
          height: '38%',
          display: 'flex',
          gap: 20,
          justifyContent: 'center',
        }}
      >
        {zones.map((zone) => (
          <div
            key={zone.id}
            style={{
              flex: 1,
              maxWidth: zones.length === 1 ? 520 : undefined,
              background: '#ffffff',
              border: '2px dashed #cbd5e1',
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              alignItems: 'center',
              paddingBottom: 16,
            }}
          >
            {zone.label && (
              <div
                style={{
                  background: '#facc15',
                  padding: '8px 24px',
                  borderRadius: 999,
                  fontWeight: 'bold',
                  fontSize: 18,
                  color: '#1e293b',
                }}
              >
                {zone.label}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Перетягувані картки */}
      {cards.map((card) => {
        const isDragging = draggingId === card.id;
        return (
          <div
            key={card.id}
            onPointerDown={(e) => handlePointerDown(e, card)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              position: 'absolute',
              left: card.x,
              top: card.y,
              minWidth: 120,
              maxWidth: 240,
              padding: card.imageUrl ? '8px' : '10px 14px',
              background: '#fff7ed',
              border: '2px solid #fb923c',
              borderRadius: 12,
              textAlign: 'center',
              fontWeight: 600,
              fontSize: 14,
              color: '#1e293b',
              cursor: isDragging ? 'grabbing' : 'grab',
              boxShadow: isDragging
                ? '0 12px 24px rgba(0,0,0,0.2)'
                : '0 4px 10px rgba(0,0,0,0.08)',
              transform: isDragging ? 'scale(1.04)' : 'scale(1)',
              transition: isDragging ? 'none' : 'transform 0.15s ease',
              zIndex: isDragging ? 50 : 10,
              touchAction: 'none',
            }}
          >
            {card.imageUrl && (
              <img
                src={card.imageUrl}
                alt=""
                draggable={false}
                style={{
                  maxWidth: '100%',
                  maxHeight: 140,
                  borderRadius: 6,
                  margin: '0 auto',
                  marginBottom: card.text ? 6 : 0,
                  pointerEvents: 'none',
                }}
              />
            )}
            {card.text && <div>{card.text}</div>}
          </div>
        );
      })}

      {/* Модальне вікно швидкого редагування */}
      {isEditing && (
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
                        title="Видалити зону"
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
                        onPaste={(e) => handleEditPaste(e, draft.id)}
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
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleEditImageAttach(draft.id, f);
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

                <button
                  type="button"
                  onClick={() =>
                    setEditDrafts([...editDrafts, { id: `c-${Date.now()}`, text: '' }])
                  }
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
                  + Додати картку
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => setIsEditing(false)}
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
                onClick={saveEditor}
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
      )}
    </div>
  );
}
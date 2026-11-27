import { memo, Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import type { Card, Zone } from '../types';
import { type ThemeConfig } from '../themes';
import { to2D, to3D, WORLD_CLAMP } from '../boardCoords';

/** Нижче порогу — клік (toggle); вище — drag + persist drop. */
const DRAG_THRESHOLD_PX = 6;
/** Відстань у world-units, нижче якої lerp вважається завершеним (B3 idle skip). */
const SETTLE_EPS = 0.004;

type PressState = {
    cardId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    dx: number;
    dz: number;
    moved: boolean;
    clickable: boolean;
};

/** Свіжа world-позиція під час drag — без React throttle і без round-trip to2D. */
type DragLive = { id: string; wx: number; wz: number };

type DraggableWrapperProps = {
    card: Card;
    index: number;
    theme: ThemeConfig;
    isDragging: boolean;
    anyGesture: boolean;
    dragLiveRef: React.MutableRefObject<DragLive | null>;
    onPressStart: (e: ThreeEvent<PointerEvent>, wx: number, wz: number) => void;
    onToggleOpen: (id: string) => void;
};

const DraggableWrapper = memo(function DraggableWrapper({
    card,
    index,
    theme,
    isDragging,
    anyGesture,
    dragLiveRef,
    onPressStart,
    onToggleOpen,
}: DraggableWrapperProps) {
    const groupRef = useRef<THREE.Group>(null);
    const initializedRef = useRef(false);
    const invalidate = useThree((s) => s.invalidate);
    const cardPosRef = useRef({ wx: 0, wz: 0 });
    const isDraggingRef = useRef(isDragging);

    const [baseWx, baseWz] = to3D(card.x, card.y);
    cardPosRef.current = { wx: baseWx, wz: baseWz };
    isDraggingRef.current = isDragging;

    const { CardComponent } = theme;

    useEffect(() => {
        if (!groupRef.current || initializedRef.current) return;
        const isOnTable = baseWz > 0.6;
        groupRef.current.position.set(baseWx, isOnTable ? 0.72 : 0.12, baseWz);
        initializedRef.current = true;
        invalidate();
    }, [baseWx, baseWz, invalidate]);

    useEffect(() => {
        invalidate();
    }, [baseWx, baseWz, isDragging, card.isOpen, invalidate]);

    useFrame((state, delta) => {
        if (!groupRef.current) return;

        const live = dragLiveRef.current;
        // live-ref з’являється одразу на pointermove — не чекаємо React isDragging
        const useLive = Boolean(live && live.id === card.id);
        const dragging = isDraggingRef.current || useLive;
        const wx = useLive && live ? live.wx : cardPosRef.current.wx;
        const wz = useLive && live ? live.wz : cardPosRef.current.wz;

        const isOnTable = wz > 0.6;
        const targetY = dragging ? 1.35 : isOnTable ? 0.72 : 0.12;
        const pos = groupRef.current.position;

        if (useLive) {
            // Snap до курсора — без lerp (інакше «гума» + дьоргання)
            pos.x = wx;
            pos.z = wz;
            pos.y = THREE.MathUtils.lerp(pos.y, targetY, Math.min(1, delta * 18));
            state.invalidate();
            return;
        }

        const dx = Math.abs(pos.x - wx);
        const dy = Math.abs(pos.y - targetY);
        const dz = Math.abs(pos.z - wz);

        if (dx < SETTLE_EPS && dy < SETTLE_EPS && dz < SETTLE_EPS) {
            pos.set(wx, targetY, wz);
            return;
        }

        const xzSpeed = Math.min(1, delta * 16);
        pos.x = THREE.MathUtils.lerp(pos.x, wx, xzSpeed);
        pos.y = THREE.MathUtils.lerp(pos.y, targetY, Math.min(1, delta * 18));
        pos.z = THREE.MathUtils.lerp(pos.z, wz, xzSpeed);
        state.invalidate();
    });

    return (
        <group
            ref={groupRef}
            onPointerDown={(e) => {
                if (anyGesture) return;
                e.stopPropagation();
                onPressStart(e, cardPosRef.current.wx, cardPosRef.current.wz);
            }}
            onPointerOver={() => {
                if (!anyGesture) {
                    document.body.style.cursor = theme.clickableCards ? 'pointer' : 'grab';
                }
            }}
            onPointerOut={() => {
                if (!anyGesture) document.body.style.cursor = 'auto';
            }}
        >
            <CardComponent
                card={card}
                index={index}
                isDragging={isDragging}
                onToggleOpen={onToggleOpen}
            />
        </group>
    );
});

// Жест: capture + window; клік vs drag розводяться в onEndGesture (B1/B2)
function GlobalDragController({
    gestureCardId,
    pressRef,
    activePointerIdRef,
    dragLiveRef,
    onDragMove,
    onDragArmed,
    onEndGesture,
}: {
    gestureCardId: string | null;
    pressRef: React.MutableRefObject<PressState | null>;
    activePointerIdRef: React.MutableRefObject<number | null>;
    dragLiveRef: React.MutableRefObject<DragLive | null>;
    onDragMove: (id: string, x: number, y: number) => void;
    onDragArmed: (id: string) => void;
    onEndGesture: (reason: 'up' | 'cancel') => void;
}) {
    const { camera, gl, invalidate } = useThree();
    const raycaster = useRef(new THREE.Raycaster());
    const dragPlane = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.35));
    const intersectPoint = useRef(new THREE.Vector3());
    const ndcRef = useRef(new THREE.Vector2());
    const onDragMoveRef = useRef(onDragMove);
    const onDragArmedRef = useRef(onDragArmed);
    const onEndGestureRef = useRef(onEndGesture);

    useEffect(() => {
        onDragMoveRef.current = onDragMove;
        onDragArmedRef.current = onDragArmed;
        onEndGestureRef.current = onEndGesture;
    }, [onDragMove, onDragArmed, onEndGesture]);

    useEffect(() => {
        if (!gestureCardId) return;

        const canvas = gl.domElement;
        const pointerId = activePointerIdRef.current;
        let ended = false;
        invalidate();

        if (pointerId != null) {
            try {
                canvas.setPointerCapture(pointerId);
            } catch {
                // У деяких iframe capture може не вдатися — window-слухачі все одно працюють
            }
        }

        const endGesture = (reason: 'up' | 'cancel') => {
            if (ended) return;
            ended = true;

            if (pointerId != null) {
                try {
                    if (canvas.hasPointerCapture(pointerId)) {
                        canvas.releasePointerCapture(pointerId);
                    }
                } catch {
                    // ignore
                }
            }
            activePointerIdRef.current = null;
            dragLiveRef.current = null;
            onEndGestureRef.current(reason);
        };

        const isActivePointer = (e: PointerEvent) =>
            pointerId == null || e.pointerId === pointerId;

        const handleWindowPointerMove = (e: PointerEvent) => {
            if (!isActivePointer(e)) return;

            const press = pressRef.current;
            if (!press) return;

            const dist = Math.hypot(e.clientX - press.startClientX, e.clientY - press.startClientY);
            if (!press.moved && dist < DRAG_THRESHOLD_PX) return;

            if (!press.moved) {
                press.moved = true;
                onDragArmedRef.current(press.cardId);
            }

            const rect = canvas.getBoundingClientRect();
            ndcRef.current.set(
                ((e.clientX - rect.left) / rect.width) * 2 - 1,
                -((e.clientY - rect.top) / rect.height) * 2 + 1
            );

            raycaster.current.setFromCamera(ndcRef.current, camera);
            if (raycaster.current.ray.intersectPlane(dragPlane.current, intersectPoint.current)) {
                const targetX = THREE.MathUtils.clamp(
                    intersectPoint.current.x - press.dx,
                    WORLD_CLAMP.minX,
                    WORLD_CLAMP.maxX
                );
                const targetZ = THREE.MathUtils.clamp(
                    intersectPoint.current.z - press.dz,
                    WORLD_CLAMP.minZ,
                    WORLD_CLAMP.maxZ
                );
                // Візуал одразу з world-coords; React/broadcast — через to2D
                dragLiveRef.current = { id: press.cardId, wx: targetX, wz: targetZ };
                const { x, y } = to2D(targetX, targetZ);
                onDragMoveRef.current(press.cardId, x, y);
                invalidate();
            }
        };

        const handleWindowPointerUp = (e: PointerEvent) => {
            if (!isActivePointer(e)) return;
            endGesture('up');
        };

        const handlePointerCancel = (e: PointerEvent) => {
            if (!isActivePointer(e)) return;
            endGesture('cancel');
        };

        const handleLostPointerCapture = (e: PointerEvent) => {
            if (!isActivePointer(e)) return;
            // Лише якщо capture справді втрачено (не наш release після end)
            if (ended) return;
            endGesture('cancel');
        };

        window.addEventListener('pointermove', handleWindowPointerMove);
        window.addEventListener('pointerup', handleWindowPointerUp);
        window.addEventListener('pointercancel', handlePointerCancel);
        canvas.addEventListener('lostpointercapture', handleLostPointerCapture);

        return () => {
            window.removeEventListener('pointermove', handleWindowPointerMove);
            window.removeEventListener('pointerup', handleWindowPointerUp);
            window.removeEventListener('pointercancel', handlePointerCancel);
            canvas.removeEventListener('lostpointercapture', handleLostPointerCapture);

            if (pointerId != null) {
                try {
                    if (canvas.hasPointerCapture(pointerId)) {
                        canvas.releasePointerCapture(pointerId);
                    }
                } catch {
                    // ignore
                }
            }

            // Unmount mid-gesture — не лишати stuck state; не toggle
            if (!ended) {
                ended = true;
                activePointerIdRef.current = null;
                dragLiveRef.current = null;
                onEndGestureRef.current('cancel');
            }
        };
    }, [gestureCardId, camera, gl, invalidate, pressRef, activePointerIdRef, dragLiveRef]);

    return null;
}

/** Кадри після mount / після resolve Suspense (frameloop=demand + Html). */
function KickFrame() {
    const invalidate = useThree((s) => s.invalidate);
    useEffect(() => {
        invalidate();
        const id = requestAnimationFrame(() => {
            invalidate();
            requestAnimationFrame(() => invalidate());
        });
        return () => cancelAnimationFrame(id);
    }, [invalidate]);
    return null;
}

type GameCanvasProps = {
    theme: ThemeConfig;
    zones: Zone[];
    cards: Card[];
    onCardMove: (id: string, x: number, y: number) => void;
    onCardDrop: () => void;
    onCardToggleOpen: (id: string) => void;
    isPreview?: boolean;
};

export function GameCanvas({
    theme,
    zones,
    cards,
    onCardMove,
    onCardDrop,
    onCardToggleOpen,
    isPreview = false,
}: GameCanvasProps) {
    /** Активний жест (від pointerdown до up/cancel), ще не обов'язково drag. */
    const [gestureCardId, setGestureCardId] = useState<string | null>(null);
    /** Візуальний drag (підняття) — лише після порогу руху. */
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const pressRef = useRef<PressState | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const dragLiveRef = useRef<DragLive | null>(null);
    const dragPlaneScratch = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.35));
    const dragHitScratch = useRef(new THREE.Vector3());

    const { ZoneComponent } = theme;

    useEffect(() => {
        return () => {
            document.body.style.cursor = 'auto';
            activePointerIdRef.current = null;
            pressRef.current = null;
            dragLiveRef.current = null;
        };
    }, []);

    const getZonePosition = (index: number, total: number): [number, number, number] => {
        const spread = total === 1 ? 0 : total === 2 ? 7.6 : total === 3 ? 9.4 : 10.8;
        const x = total === 1 ? 0 : -spread / 2 + (spread / (total - 1)) * index;
        return [x, 0, 2.15];
    };

    const zoneWidth =
        zones.length === 1 ? 4.8 : zones.length === 2 ? 4.2 : zones.length === 3 ? 3.1 : 2.4;

    const handleEndGesture = (reason: 'up' | 'cancel') => {
        const press = pressRef.current;
        pressRef.current = null;
        activePointerIdRef.current = null;
        dragLiveRef.current = null;
        setGestureCardId(null);
        setDraggingId(null);
        document.body.style.cursor = 'auto';

        if (!press) return;

        // XOR: або persist після drag, або toggle по кліку — ніколи обидва (B2).
        if (press.moved) {
            onCardDrop();
        } else if (reason === 'up' && press.clickable) {
            onCardToggleOpen(press.cardId);
        }
    };

    const heavyScene = cards.length >= 12;

    return (
        <Canvas
            frameloop="demand"
            dpr={heavyScene ? [1, 1.25] : [1, 1.5]}
            performance={{ min: 0.5 }}
            camera={{ position: [0, 8.2, 14.2], fov: 40 }}
            onCreated={({ camera }) => camera.lookAt(0, 0.3, -0.2)}
            style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
            <KickFrame />
            <color attach="background" args={[theme.bgColor]} />

            <ambientLight intensity={0.95} />
            <directionalLight position={[4, 10, 8]} intensity={0.9} />

            <GlobalDragController
                gestureCardId={gestureCardId}
                pressRef={pressRef}
                activePointerIdRef={activePointerIdRef}
                dragLiveRef={dragLiveRef}
                onDragMove={onCardMove}
                onDragArmed={(id) => {
                    setDraggingId(id);
                    document.body.style.cursor = 'grabbing';
                }}
                onEndGesture={handleEndGesture}
            />

            {/* Підлога кімнати */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
                <planeGeometry args={[36, 20]} />
                <meshStandardMaterial color={theme.tableColor} roughness={0.85} />
            </mesh>

            {/* Задня стіна кімнати */}
            <mesh position={[0, 2.8, -4.4]}>
                <planeGeometry args={[36, 6.2]} />
                <meshStandardMaterial color={theme.wallColor} roughness={0.9} />
            </mesh>

            {/* Декоративна балка */}
            <mesh position={[0, 1.35, -4.32]}>
                <boxGeometry args={[36, 0.28, 0.18]} />
                <meshStandardMaterial color={theme.trimColor} roughness={0.7} />
            </mesh>
            <mesh position={[0, 3.85, -4.32]}>
                <boxGeometry args={[36, 0.35, 0.22]} />
                <meshStandardMaterial color={theme.trimColor} roughness={0.7} />
            </mesh>

            <ContactShadows
                position={[0, -0.01, 0]}
                opacity={heavyScene ? 0.18 : 0.28}
                scale={22}
                blur={heavyScene ? 1.2 : 2}
                far={3}
                frames={1}
                resolution={heavyScene ? 256 : 512}
            />

            <Suspense fallback={null}>
                {/* Після lazy-тем: ще раз invalidate, щоб Html одразу спроектувався */}
                <KickFrame />
                {zones.map((zone, idx) => (
                    <ZoneComponent
                        key={zone.id}
                        zone={zone}
                        position={getZonePosition(idx, zones.length)}
                        width={zoneWidth}
                        isPreview={isPreview}
                    />
                ))}

                {cards.map((card, idx) => (
                    <DraggableWrapper
                        key={card.id}
                        card={card}
                        index={idx}
                        theme={theme}
                        isDragging={draggingId === card.id}
                        anyGesture={gestureCardId !== null}
                        dragLiveRef={dragLiveRef}
                        onPressStart={(e, wx, wz) => {
                            e.ray.intersectPlane(dragPlaneScratch.current, dragHitScratch.current);

                            pressRef.current = {
                                cardId: card.id,
                                pointerId: e.pointerId,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                dx: dragHitScratch.current.x - wx,
                                dz: dragHitScratch.current.z - wz,
                                moved: false,
                                clickable: theme.clickableCards,
                            };
                            activePointerIdRef.current = e.pointerId;
                            setGestureCardId(card.id);
                        }}
                        onToggleOpen={onCardToggleOpen}
                    />
                ))}
            </Suspense>
        </Canvas>
    );
}

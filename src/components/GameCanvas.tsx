import { useEffect, useRef, useState } from 'react';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import type { Card, Zone } from '../types';
import { type ThemeConfig } from '../themes';

function to3D(x: number, y: number): [number, number] {
    const wx = ((x - 450) / 450) * 6.8;
    const wz = ((y - 280) / 280) * 3.8;
    return [wx, wz];
}

function to2D(wx: number, wz: number): { x: number; y: number } {
    const x = Math.round((wx / 6.8) * 450 + 450);
    const y = Math.round((wz / 3.8) * 280 + 280);
    return { x, y };
}

type DraggableWrapperProps = {
    card: Card;
    index: number;
    theme: ThemeConfig;
    isDragging: boolean;
    anyDragging: boolean;
    onStartDrag: (e: ThreeEvent<PointerEvent>, wx: number, wz: number) => void;
    onToggleOpen: (id: string) => void;
};

function DraggableWrapper({
    card,
    index,
    theme,
    isDragging,
    anyDragging,
    onStartDrag,
    onToggleOpen,
}: DraggableWrapperProps) {
    const [wx, wz] = to3D(card.x, card.y);
    const groupRef = useRef<THREE.Group>(null);
    const pointerDownPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const initializedRef = useRef(false);

    const { CardComponent } = theme;

    useEffect(() => {
        if (!groupRef.current || initializedRef.current) return;
        const isOnTable = wz > 0.6;
        groupRef.current.position.set(wx, isOnTable ? 0.72 : 0.12, wz);
        initializedRef.current = true;
    }, [wx, wz]);

    useFrame((_, delta) => {
        if (!groupRef.current) return;
        const isOnTable = wz > 0.6;
        // Коли тягнемо — завжди тримаємо високо (1.35), щоб не зачіпати столи
        const targetY = isDragging ? 1.35 : isOnTable ? 0.72 : 0.12;
        const xzSpeed = isDragging ? Math.min(1, delta * 28) : Math.min(1, delta * 16);

        groupRef.current.position.x = THREE.MathUtils.lerp(groupRef.current.position.x, wx, xzSpeed);
        groupRef.current.position.y = THREE.MathUtils.lerp(
            groupRef.current.position.y,
            targetY,
            Math.min(1, delta * 18)
        );
        groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, wz, xzSpeed);
    });

    return (
        <group
            ref={groupRef}
            onPointerDown={(e) => {
                if (anyDragging) return;
                e.stopPropagation();
                pointerDownPos.current = { x: e.clientX, y: e.clientY };
                onStartDrag(e, wx, wz);
            }}
            onPointerUp={(e) => {
                if (!theme.clickableCards) return;
                const dist = Math.hypot(
                    e.clientX - pointerDownPos.current.x,
                    e.clientY - pointerDownPos.current.y
                );
                if (dist < 5) {
                    e.stopPropagation();
                    onToggleOpen(card.id);
                }
            }}
            onPointerOver={() => {
                if (!anyDragging) {
                    document.body.style.cursor = theme.clickableCards ? 'pointer' : 'grab';
                }
            }}
            onPointerOut={() => {
                if (!anyDragging) document.body.style.cursor = 'auto';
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
}

// Контролер перетягування, прив'язаний до window (ніколи не втрачає курсор)
function GlobalDragController({
    draggingId,
    dragOffsetRef,
    onCardMove,
    onEndDrag,
}: {
    draggingId: string | null;
    dragOffsetRef: React.MutableRefObject<{ dx: number; dz: number }>;
    onCardMove: (id: string, x: number, y: number) => void;
    onEndDrag: () => void;
}) {
    const { camera, gl } = useThree();
    const raycaster = useRef(new THREE.Raycaster());
    const dragPlane = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.35)); // Площина на висоті піднятої картки y = 1.35
    const intersectPoint = useRef(new THREE.Vector3());
    const onCardMoveRef = useRef(onCardMove);
    const onEndDragRef = useRef(onEndDrag);

    useEffect(() => {
        onCardMoveRef.current = onCardMove;
        onEndDragRef.current = onEndDrag;
    }, [onCardMove, onEndDrag]);

    useEffect(() => {
        if (!draggingId) return;

        const handleWindowPointerMove = (e: PointerEvent) => {
            const rect = gl.domElement.getBoundingClientRect();
            const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

            raycaster.current.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
            if (raycaster.current.ray.intersectPlane(dragPlane.current, intersectPoint.current)) {
                const targetX = THREE.MathUtils.clamp(
                    intersectPoint.current.x - dragOffsetRef.current.dx,
                    -7.2,
                    7.2
                );
                const targetZ = THREE.MathUtils.clamp(
                    intersectPoint.current.z - dragOffsetRef.current.dz,
                    -3.5,
                    3.6
                );
                const { x, y } = to2D(targetX, targetZ);
                onCardMoveRef.current(draggingId, x, y);
            }
        };

        const handleWindowPointerUp = () => {
            onEndDragRef.current();
        };

        window.addEventListener('pointermove', handleWindowPointerMove);
        window.addEventListener('pointerup', handleWindowPointerUp);

        return () => {
            window.removeEventListener('pointermove', handleWindowPointerMove);
            window.removeEventListener('pointerup', handleWindowPointerUp);
        };
    }, [draggingId, camera, gl, dragOffsetRef]);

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
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const dragOffsetRef = useRef<{ dx: number; dz: number }>({ dx: 0, dz: 0 });

    const { ZoneComponent } = theme;

    const getZonePosition = (index: number, total: number): [number, number, number] => {
        const spread = total === 1 ? 0 : total === 2 ? 7.6 : total === 3 ? 9.4 : 10.8;
        const x = total === 1 ? 0 : -spread / 2 + (spread / (total - 1)) * index;
        return [x, 0, 2.15];
    };

    const zoneWidth =
        zones.length === 1 ? 4.8 : zones.length === 2 ? 4.2 : zones.length === 3 ? 3.1 : 2.4;

    const handleEndDrag = () => {
        setDraggingId(null);
        document.body.style.cursor = 'auto';
        onCardDrop();
    };

    return (
        <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 8.2, 14.2], fov: 40 }}
            onCreated={({ camera }) => camera.lookAt(0, 0.3, -0.2)}
            style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
            <color attach="background" args={[theme.bgColor]} />

            <ambientLight intensity={0.95} />
            <directionalLight position={[4, 10, 8]} intensity={0.9} />

            <GlobalDragController
                draggingId={draggingId}
                dragOffsetRef={dragOffsetRef}
                onCardMove={onCardMove}
                onEndDrag={handleEndDrag}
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

            <ContactShadows position={[0, -0.01, 0]} opacity={0.28} scale={22} blur={2} far={3} />

            {/* Столи / поштові скриньки */}
            {zones.map((zone, idx) => (
                <ZoneComponent
                    key={zone.id}
                    zone={zone}
                    position={getZonePosition(idx, zones.length)}
                    width={zoneWidth}
                    isPreview={isPreview}
                />
            ))}

            {/* Інтерактивні картки */}
            {cards.map((card, idx) => (
                <DraggableWrapper
                    key={card.id}
                    card={card}
                    index={idx}
                    theme={theme}
                    isDragging={draggingId === card.id}
                    anyDragging={draggingId !== null}
                    onStartDrag={(e, wx, wz) => {
                        // Рахуємо зміщення на тій самій площині y = 1.35, по якій іде перетягування
                        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.35);
                        const hit = new THREE.Vector3();
                        e.ray.intersectPlane(plane, hit);

                        setDraggingId(card.id);
                        dragOffsetRef.current = { dx: hit.x - wx, dz: hit.z - wz };
                        document.body.style.cursor = 'grabbing';
                    }}
                    onToggleOpen={onCardToggleOpen}
                />
            ))}
        </Canvas>
    );
}
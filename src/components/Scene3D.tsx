import { useRef, useState } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { Html, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import type { Card, Zone } from '../types';

function to3D(x: number, y: number): [number, number] {
    const wx = ((x - 450) / 450) * 6.5;
    const wz = ((y - 300) / 300) * 4.2;
    return [wx, wz];
}

function to2D(wx: number, wz: number): { x: number; y: number } {
    const x = Math.round((wx / 6.5) * 450 + 450);
    const y = Math.round((wz / 4.2) * 300 + 300);
    return { x, y };
}

type Scene3DProps = {
    zones: Zone[];
    cards: Card[];
    onCardMove: (id: string, x: number, y: number) => void;
    onCardDrop: () => void;
};

export function Scene3D({ zones, cards, onCardMove, onCardDrop }: Scene3DProps) {
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const dragOffsetRef = useRef<{ dx: number; dz: number }>({ dx: 0, dz: 0 });

    const getZonePosition = (index: number, total: number): [number, number, number] => {
        const spread = total === 1 ? 0 : total === 2 ? 6.5 : total === 3 ? 8.5 : 10;
        const x = total === 1 ? 0 : -spread / 2 + (spread / (total - 1)) * index;
        return [x, 0, 2.7];
    };

    const zoneWidth =
        zones.length === 1 ? 5.6 : zones.length === 2 ? 4.8 : zones.length === 3 ? 3.5 : 2.7;

    const handlePlanePointerMove = (e: ThreeEvent<PointerEvent>) => {
        if (!draggingId) return;
        e.stopPropagation();

        const targetX = THREE.MathUtils.clamp(e.point.x - dragOffsetRef.current.dx, -7.2, 7.2);
        const targetZ = THREE.MathUtils.clamp(e.point.z - dragOffsetRef.current.dz, -4.2, 4.4);

        const { x, y } = to2D(targetX, targetZ);
        onCardMove(draggingId, x, y);
    };

    const handlePlanePointerUp = () => {
        if (!draggingId) return;
        setDraggingId(null);
        document.body.style.cursor = 'auto';
        onCardDrop();
    };

    return (
        <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 10.5, 7.2], fov: 40 }}
            style={{ width: '100%', height: '100%', touchAction: 'none' }}
            onPointerMissed={handlePlanePointerUp}
        >
            <color attach="background" args={['#e0f2fe']} />

            <ambientLight intensity={0.85} />
            <directionalLight position={[6, 12, 8]} intensity={1.1} />

            {/* Поверхня столу */}
            <mesh
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, -0.05, 0]}
                onPointerMove={handlePlanePointerMove}
                onPointerUp={handlePlanePointerUp}
            >
                <planeGeometry args={[30, 22]} />
                <meshStandardMaterial color="#fef3c7" roughness={0.9} />
            </mesh>

            <ContactShadows position={[0, -0.04, 0]} opacity={0.35} scale={22} blur={2} far={3} />

            {/* Цільові 3D-зони */}
            {zones.map((zone, idx) => {
                const pos = getZonePosition(idx, zones.length);
                return (
                    <group key={zone.id} position={pos}>
                        <mesh position={[0, 0.1, 0]}>
                            <boxGeometry args={[zoneWidth, 0.2, 2.9]} />
                            <meshStandardMaterial color="#f59e0b" roughness={0.4} />
                        </mesh>
                        <mesh position={[0, 0.21, 0]}>
                            <boxGeometry args={[zoneWidth - 0.24, 0.04, 2.66]} />
                            <meshStandardMaterial color="#fffbeb" roughness={0.6} />
                        </mesh>

                        {zone.label && (
                            <Html
                                position={[0, 0.35, 1.65]}
                                center
                                sprite
                                transform
                                scale={0.42}
                                style={{ pointerEvents: 'none' }}
                            >
                                <div
                                    style={{
                                        background: '#facc15',
                                        border: '3px solid #ca8a04',
                                        padding: '8px 26px',
                                        borderRadius: 999,
                                        fontWeight: 800,
                                        fontSize: 22,
                                        color: '#1e293b',
                                        whiteSpace: 'nowrap',
                                        boxShadow: '0 4px 10px rgba(0,0,0,0.15)',
                                    }}
                                >
                                    {zone.label}
                                </div>
                            </Html>
                        )}
                    </group>
                );
            })}

            {/* 3D-фішки з білборд-карткою, розгорнутою до гравця */}
            {cards.map((card) => {
                const [wx, wz] = to3D(card.x, card.y);
                const isDragging = draggingId === card.id;
                const elevation = isDragging ? 0.7 : 0.22;

                return (
                    <group
                        key={card.id}
                        position={[wx, elevation, wz]}
                        onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingId(card.id);
                            dragOffsetRef.current = { dx: e.point.x - wx, dz: e.point.z - wz };
                            document.body.style.cursor = 'grabbing';
                        }}
                        onPointerOver={() => {
                            if (!draggingId) document.body.style.cursor = 'grab';
                        }}
                        onPointerOut={() => {
                            if (!draggingId) document.body.style.cursor = 'auto';
                        }}
                    >
                        {/* Об'ємна 3D-підставка під карткою */}
                        <mesh rotation={[0, isDragging ? 0.08 : 0, 0]}>
                            <cylinderGeometry args={[0.95, 1.05, 0.22, 24]} />
                            <meshStandardMaterial
                                color={isDragging ? '#f97316' : '#fb923c'}
                                roughness={0.35}
                            />
                        </mesh>

                        {/* Картка з текстом і скріншотом — завжди дивиться прямо в камеру */}
                        <Html
                            position={[0, 0.85, 0]}
                            center
                            sprite
                            transform
                            scale={0.45}
                            style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                            <div
                                style={{
                                    minWidth: 150,
                                    maxWidth: 260,
                                    background: '#ffffff',
                                    border: isDragging ? '3px solid #ea580c' : '3px solid #fb923c',
                                    borderRadius: 14,
                                    padding: card.imageUrl ? '8px' : '10px 16px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    textAlign: 'center',
                                    fontWeight: 700,
                                    fontSize: 18,
                                    color: '#1e293b',
                                    boxShadow: isDragging
                                        ? '0 14px 28px rgba(0,0,0,0.25)'
                                        : '0 6px 14px rgba(0,0,0,0.14)',
                                }}
                            >
                                {card.imageUrl && (
                                    <img
                                        src={card.imageUrl}
                                        alt=""
                                        draggable={false}
                                        style={{
                                            maxWidth: '100%',
                                            maxHeight: 150,
                                            borderRadius: 8,
                                            marginBottom: card.text ? 6 : 0,
                                        }}
                                    />
                                )}
                                {card.text && <div>{card.text}</div>}
                            </div>
                        </Html>
                    </group>
                );
            })}
        </Canvas>
    );
}
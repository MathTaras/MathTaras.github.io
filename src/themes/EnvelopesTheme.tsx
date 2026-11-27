import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { CardVisualProps, ZoneVisualProps } from '../types';

export function EnvelopeZone({ zone, position, width }: ZoneVisualProps) {
    return (
        <group position={position}>
            {/* Основний корпус поштової скриньки */}
            <RoundedBox args={[width, 0.55, 2.3]} radius={0.12} smoothness={3} position={[0, 0.28, 0]}>
                <meshStandardMaterial color="#2563eb" roughness={0.45} />
            </RoundedBox>

            {/* Кришка скриньки */}
            <RoundedBox
                args={[width + 0.16, 0.14, 2.46]}
                radius={0.07}
                smoothness={3}
                position={[0, 0.6, 0]}
            >
                <meshStandardMaterial color="#1d4ed8" roughness={0.4} />
            </RoundedBox>

            {/* Темний проріз для листів зверху */}
            <mesh position={[0, 0.68, -0.45]}>
                <boxGeometry args={[width * 0.72, 0.03, 0.28]} />
                <meshStandardMaterial color="#0f172a" roughness={0.9} />
            </mesh>

            {/* Лоток зверху, куди кладуться відкриті конверти */}
            <mesh position={[0, 0.675, 0.42]}>
                <boxGeometry args={[width * 0.85, 0.02, 1.2]} />
                <meshStandardMaterial color="#dbeafe" roughness={0.7} />
            </mesh>

            {/* Назва скриньки */}
            {zone.label && (
                <Html
                    zIndexRange={[40, 10]}
                    position={[0, 0.32, 1.28]}
                    center
                    sprite
                    transform
                    scale={0.4}
                    style={{ pointerEvents: 'none' }}
                >
                    <div
                        style={{
                            background: '#facc15',
                            border: '3px solid #ca8a04',
                            padding: '6px 22px',
                            borderRadius: 12,
                            fontWeight: 800,
                            fontSize: 22,
                            color: '#1e293b',
                            whiteSpace: 'nowrap',
                            boxShadow: '0 4px 10px rgba(0,0,0,0.2)',
                        }}
                    >
                        {zone.label}
                    </div>
                </Html>
            )}
        </group>
    );
}

export function EnvelopeCard({ card, index, isDragging }: CardVisualProps) {
    const isOpen = Boolean(card.isOpen);
    const envelopeRef = useRef<THREE.Group>(null);
    const flapRef = useRef<THREE.Group>(null);
    const paperRef = useRef<THREE.Group>(null);
    const progressRef = useRef<number>(isOpen ? 1 : 0);

    const flapGeometry = useMemo(() => {
        const shape = new THREE.Shape();
        shape.moveTo(-1.05, 0);
        shape.lineTo(1.05, 0);
        shape.lineTo(0, -0.78);
        shape.closePath();

        const geom = new THREE.ShapeGeometry(shape);
        geom.rotateX(-Math.PI / 2);
        return geom;
    }, []);

    useFrame((_, delta) => {
        const target = isOpen ? 1 : 0;
        progressRef.current = THREE.MathUtils.lerp(
            progressRef.current,
            target,
            Math.min(1, delta * 9)
        );
        const p = progressRef.current;

        if (flapRef.current) {
            flapRef.current.rotation.x = p * Math.PI * 0.88;
        }

        if (paperRef.current) {
            paperRef.current.position.y = 0.1 + p * 1.05;
            paperRef.current.position.z = -0.15 + p * 0.1;
            const scale = 0.3 + p * 0.7;
            paperRef.current.scale.set(scale, scale, scale);
        }

        if (envelopeRef.current) {
            const targetRotY = isDragging ? 0.05 : 0;
            envelopeRef.current.rotation.y = THREE.MathUtils.lerp(
                envelopeRef.current.rotation.y,
                targetRotY,
                Math.min(1, delta * 10)
            );
        }
    });

    return (
        <group ref={envelopeRef}>
            {/* Основа конверта */}
            <RoundedBox args={[2.15, 0.16, 1.45]} radius={0.05} smoothness={2}>
                <meshStandardMaterial color="#f5e6c8" roughness={0.65} />
            </RoundedBox>

            {/* Внутрішня кишеня */}
            <mesh position={[0, 0.082, -0.15]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.98, 1.0]} />
                <meshStandardMaterial color="#d6c29f" roughness={0.8} />
            </mesh>

            {/* Клапан конверта */}
            <group ref={flapRef} position={[0, 0.09, -0.71]}>
                <mesh geometry={flapGeometry}>
                    <meshStandardMaterial color="#ebd7b2" roughness={0.6} side={THREE.DoubleSide} />
                </mesh>
                {/* Червона сургучева печатка */}
                <mesh position={[0, 0.02, 0.65]}>
                    <cylinderGeometry args={[0.19, 0.19, 0.035, 18]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.4} />
                </mesh>
            </group>

            {/* Бейдж закритого конверта (рендериться ТІЛЬКИ коли конверт закритий) */}
            {!isOpen && (
                <Html
                    zIndexRange={[40, 10]}
                    position={[0, 0.25, 0.35]}
                    center
                    sprite
                    transform
                    scale={0.36}
                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                    <div
                        style={{
                            background: 'rgba(255, 255, 255, 0.95)',
                            border: '2px solid #d97706',
                            borderRadius: 999,
                            padding: '3px 14px',
                            fontSize: 16,
                            fontWeight: 800,
                            color: '#92400e',
                            whiteSpace: 'nowrap',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
                        }}
                    >
                        #{index + 1} · Натисни
                    </div>
                </Html>
            )}

            {/* Аркуш із завданням (рендериться ТІЛЬКИ коли конверт відкритий) */}
            {isOpen && (
                <group ref={paperRef} position={[0, 0.1, -0.15]}>
                    <Html
                        zIndexRange={[40, 10]}
                        center
                        sprite
                        transform
                        scale={0.45}
                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                        <div
                            style={{
                                minWidth: 170,
                                maxWidth: 280,
                                background: '#ffffff',
                                border: '3px solid #3b82f6',
                                borderRadius: 12,
                                padding: card.imageUrl ? '8px' : '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                textAlign: 'center',
                                fontWeight: 700,
                                fontSize: 18,
                                color: '#1e293b',
                                boxShadow: '0 12px 28px rgba(15, 23, 42, 0.22)',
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
                                        borderRadius: 6,
                                        marginBottom: card.text ? 6 : 0,
                                    }}
                                />
                            )}
                            {card.text && <div>{card.text}</div>}
                        </div>
                    </Html>
                </group>
            )}
        </group>
    );
}
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { CardVisualProps, ZoneVisualProps } from '../types';

const SETTLE_EPS = 0.004;

export function BurgerTableZone({ zone, position, width, isPreview }: ZoneVisualProps) {
    const radius = Math.min(1.65, width * 0.42);

    return (
        <group position={position}>
            {/* Червоний обідок круглого столу (як штурвал) */}
            <mesh position={[0, 0.62, 0]}>
                <cylinderGeometry args={[radius, radius, 0.14, 32]} />
                <meshStandardMaterial color="#b91c1c" roughness={0.45} />
            </mesh>

            {/* Жовта стільниця всередині */}
            <mesh position={[0, 0.695, 0]}>
                <cylinderGeometry args={[radius * 0.82, radius * 0.82, 0.02, 32]} />
                <meshStandardMaterial color="#facc15" roughness={0.5} />
            </mesh>

            {/* Синій центр столу */}
            <mesh position={[0, 0.71, 0]}>
                <cylinderGeometry args={[radius * 0.3, radius * 0.3, 0.015, 24]} />
                <meshStandardMaterial color="#38bdf8" roughness={0.5} />
            </mesh>

            {/* Ніжка столу */}
            <mesh position={[0, 0.31, 0]}>
                <cylinderGeometry args={[0.14, 0.2, 0.6, 16]} />
                <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>

            {/* Два сині стільці з боків столу */}
            {[-radius - 0.35, radius + 0.35].map((chairX, idx) => (
                <group key={idx} position={[chairX, 0, 0]}>
                    {/* Сидіння */}
                    <RoundedBox args={[0.55, 0.08, 0.55]} radius={0.02} position={[0, 0.38, 0]}>
                        <meshStandardMaterial color="#334155" />
                    </RoundedBox>
                    {/* Спинка */}
                    <RoundedBox
                        args={[0.1, 0.55, 0.55]}
                        radius={0.02}
                        position={[chairX < 0 ? -0.22 : 0.22, 0.68, 0]}
                    >
                        <meshStandardMaterial color="#334155" />
                    </RoundedBox>
                    {/* Ніжка стільця */}
                    <mesh position={[0, 0.19, 0]}>
                        <cylinderGeometry args={[0.06, 0.08, 0.38, 12]} />
                        <meshStandardMaterial color="#1e293b" />
                    </mesh>
                </group>
            ))}

            {/* Велика жовта табличка під столом (як на референсі) */}
            {zone.label && !isPreview && (
                <Html
                    zIndexRange={[10, 0]}
                    position={[0, 0.22, radius + 0.35]}
                    center
                    sprite
                    transform
                    scale={0.38}
                    style={{ pointerEvents: 'none' }}
                >
                    <div
                        style={{
                            background: '#facc15',
                            border: '3px solid #eab308',
                            padding: '6px 28px',
                            borderRadius: 999,
                            fontWeight: 800,
                            fontSize: 24,
                            color: '#1e293b',
                            whiteSpace: 'nowrap',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                        }}
                    >
                        {zone.label}
                    </div>
                </Html>
            )}
        </group>
    );
}

export function BurgerCard({ card, isDragging }: CardVisualProps) {
    const burgerRef = useRef<THREE.Group>(null);
    const invalidate = useThree((s) => s.invalidate);

    useEffect(() => {
        invalidate();
    }, [isDragging, invalidate]);

    useFrame((state, delta) => {
        if (!burgerRef.current) return;
        // Легке похитування бургера при захопленні
        const targetRotZ = isDragging ? 0.1 : 0;
        const cur = burgerRef.current.rotation.z;
        if (!isDragging && Math.abs(cur - targetRotZ) < SETTLE_EPS) {
            burgerRef.current.rotation.z = targetRotZ;
            return;
        }
        burgerRef.current.rotation.z = THREE.MathUtils.lerp(cur, targetRotZ, Math.min(1, delta * 10));
        state.invalidate();
    });

    return (
        <group ref={burgerRef}>
            {/* Біла тарілка */}
            <mesh position={[0, 0.03, 0]}>
                <cylinderGeometry args={[0.92, 0.78, 0.06, 16]} />
                <meshStandardMaterial color="#ffffff" roughness={0.3} />
            </mesh>

            {/* Нижня булочка */}
            <mesh position={[0, 0.12, 0]}>
                <cylinderGeometry args={[0.68, 0.65, 0.13, 16]} />
                <meshStandardMaterial color="#d97706" roughness={0.65} />
            </mesh>

            {/* Котлета */}
            <mesh position={[0, 0.23, 0]}>
                <cylinderGeometry args={[0.72, 0.72, 0.12, 16]} />
                <meshStandardMaterial color="#451a03" roughness={0.8} />
            </mesh>

            {/* Скибочка сиру */}
            <mesh position={[0, 0.3, 0]} rotation={[0, 0.4, 0]}>
                <boxGeometry args={[1.05, 0.03, 1.05]} />
                <meshStandardMaterial color="#facc15" roughness={0.4} />
            </mesh>

            {/* Лист салату */}
            <mesh position={[0, 0.34, 0]}>
                <cylinderGeometry args={[0.76, 0.74, 0.05, 12]} />
                <meshStandardMaterial color="#22c55e" roughness={0.6} />
            </mesh>

            {/* Верхня купольна булочка */}
            <mesh position={[0, 0.37, 0]} scale={[1, 0.62, 1]}>
                <sphereGeometry args={[0.68, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial color="#ea580c" roughness={0.55} />
            </mesh>

            {/* Шпажка прапорця */}
            <mesh position={[0, 0.85, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 0.6, 6]} />
                <meshStandardMaterial color="#fde68a" />
            </mesh>

            {/* Прапорець із завданням — Html (чіткий текст, як раніше) */}
            <Html
                zIndexRange={[40, 10]}
                position={[0, 1.22, 0]}
                center
                sprite
                transform
                scale={0.35}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
                <div
                    style={{
                        minWidth: 155,
                        maxWidth: 260,
                        background: '#fffbeb',
                        border: '3px solid #ea580c',
                        borderRadius: 12,
                        padding: card.imageUrl ? '8px' : '10px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        fontWeight: 700,
                        fontSize: 18,
                        color: '#1e293b',
                        boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
                    }}
                >
                    {card.imageUrl && (
                        <img
                            src={card.imageUrl}
                            alt=""
                            draggable={false}
                            style={{
                                maxWidth: '100%',
                                maxHeight: 145,
                                borderRadius: 6,
                                marginBottom: card.text ? 6 : 0,
                            }}
                        />
                    )}
                    {card.text && <div>{card.text}</div>}
                </div>
            </Html>
        </group>
    );
}

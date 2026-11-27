import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { CardVisualProps, ZoneVisualProps } from '../types';

const SETTLE_EPS = 0.004;
/** Час тримати Html після isOpen=false, щоб lerp закриття дограв (B9). */
const PAPER_UNMOUNT_MS = 480;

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

/** Бейдж закритого конверта як texture (без DOM Html × N) — B3. */
function useClosedBadgeTexture(index: number) {
    const texture = useMemo(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.clearRect(0, 0, 256, 64);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 6;
        const r = 28;
        ctx.beginPath();
        ctx.moveTo(r, 4);
        ctx.arcTo(252, 4, 252, 60, r);
        ctx.arcTo(252, 60, 4, 60, r);
        ctx.arcTo(4, 60, 4, 4, r);
        ctx.arcTo(4, 4, 252, 4, r);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#92400e';
        ctx.font = 'bold 28px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${index + 1} · Натисни`, 128, 34);

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
    }, [index]);

    useEffect(() => {
        return () => {
            texture?.dispose();
        };
    }, [texture]);

    return texture;
}

export function EnvelopeCard({ card, index, isDragging }: CardVisualProps) {
    const isOpen = Boolean(card.isOpen);
    const envelopeRef = useRef<THREE.Group>(null);
    const flapRef = useRef<THREE.Group>(null);
    const paperRef = useRef<THREE.Group>(null);
    const progressRef = useRef<number>(isOpen ? 1 : 0);
    const invalidate = useThree((s) => s.invalidate);
    const badgeTexture = useClosedBadgeTexture(index);
    // Html лишається під час анімації закриття, щоб не обривати lerp і не reload img (B9)
    const [showPaperHtml, setShowPaperHtml] = useState(isOpen);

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

    useEffect(() => {
        return () => {
            flapGeometry.dispose();
        };
    }, [flapGeometry]);

    useEffect(() => {
        if (isOpen) {
            setShowPaperHtml(true);
            return;
        }
        const t = window.setTimeout(() => setShowPaperHtml(false), PAPER_UNMOUNT_MS);
        return () => window.clearTimeout(t);
    }, [isOpen]);

    useEffect(() => {
        invalidate();
    }, [isOpen, isDragging, showPaperHtml, invalidate]);

    useFrame((state, delta) => {
        const target = isOpen ? 1 : 0;
        const prev = progressRef.current;
        progressRef.current = THREE.MathUtils.lerp(prev, target, Math.min(1, delta * 9));
        const p = progressRef.current;
        const animating = Math.abs(p - target) > SETTLE_EPS;

        if (flapRef.current) {
            flapRef.current.rotation.x = p * Math.PI * 0.88;
        }

        if (paperRef.current) {
            paperRef.current.position.y = 0.1 + p * 1.05;
            paperRef.current.position.z = -0.15 + p * 0.1;
            const scale = 0.3 + p * 0.7;
            paperRef.current.scale.set(scale, scale, scale);
            paperRef.current.visible = p > 0.02;
        }

        let rotAnimating = false;
        if (envelopeRef.current) {
            const targetRotY = isDragging ? 0.05 : 0;
            const cur = envelopeRef.current.rotation.y;
            if (Math.abs(cur - targetRotY) > SETTLE_EPS || isDragging) {
                envelopeRef.current.rotation.y = THREE.MathUtils.lerp(
                    cur,
                    targetRotY,
                    Math.min(1, delta * 10)
                );
                rotAnimating = Math.abs(envelopeRef.current.rotation.y - targetRotY) > SETTLE_EPS;
            } else {
                envelopeRef.current.rotation.y = targetRotY;
            }
        }

        if (animating || rotAnimating || isDragging) {
            state.invalidate();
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

            {/* Бейдж закритого конверта — CanvasTexture замість Html (B3) */}
            {!isOpen && badgeTexture && (
                <mesh position={[0, 0.28, 0.35]} rotation={[-0.35, 0, 0]}>
                    <planeGeometry args={[1.35, 0.34]} />
                    <meshBasicMaterial map={badgeTexture} transparent depthWrite={false} />
                </mesh>
            )}

            {/* Аркуш із завданням — Html (чіткий текст); unmount з затримкою (B9) */}
            {showPaperHtml && (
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

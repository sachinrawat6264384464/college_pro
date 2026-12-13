'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export type LiquidSweepDirection = 'to-left' | 'to-right' | null;

export interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  liquidSide?: 'right' | 'left';
  heroTitle?: string;
  heroSubtitle?: string;
  isSurging?: boolean;
  sweepDirection?: LiquidSweepDirection;
  /** 'flood' keeps card covered after pouring across (used before sign-in redirect). 'flip' floods then settles on target side. */
  sweepMode?: 'flip' | 'flood';
}

interface LiquidFrameState {
  anchor: 'right' | 'left';
  edges: [number, number, number, number, number];
  droplets: Array<{ x: number; y: number; r: number; opacity: number }>;
  contentOpacity: number;
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function buildSmoothWavePath(
  anchor: 'right' | 'left',
  edges: [number, number, number, number, number],
): string {
  const ys = [0, 135, 270, 405, 540] as const;
  const [x0, x1, x2, x3, x4] = edges.map((v) => v.toFixed(1)) as [
    string,
    string,
    string,
    string,
    string,
  ];
  const anchorX = anchor === 'right' ? 820 : 0;

  return [
    `M ${anchorX},${ys[0]}`,
    `L ${x0},${ys[0]}`,
    `C ${x0},68 ${x1},68 ${x1},${ys[1]}`,
    `C ${x1},202 ${x2},202 ${x2},${ys[2]}`,
    `C ${x2},338 ${x3},338 ${x3},${ys[3]}`,
    `C ${x3},472 ${x4},472 ${x4},${ys[4]}`,
    `L ${anchorX},${ys[4]}`,
    'Z',
  ].join(' ');
}

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="32"
        height="22"
        viewBox="0 0 40 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M2.5 23.5L11.2 6.8C12.3 4.7 15.2 4.6 16.5 6.6L20.4 13L25.1 5.6C26.4 3.5 29.5 3.6 30.6 5.8L38 20.5C38.8 22.1 37.6 24 35.8 24H27.4C26 24 24.8 23.1 24.4 21.8L22.5 16.4L19.1 21.8C18.5 22.8 17.4 23.5 16.1 23.5H2.5Z"
          fill="#141517"
        />
      </svg>
      <span className="text-[19px] font-extrabold tracking-[-0.03em] text-[#141517]">
        CampusCore
      </span>
    </div>
  );
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  liquidSide = 'right',
  heroTitle = 'Hello,\nscholar.',
  heroSubtitle = 'Your campus achievements start here.',
  isSurging = false,
  sweepDirection = null,
  sweepMode = 'flip',
}: AuthShellProps) {
  const isRight = liquidSide === 'right';
  const idleAnchor: 'right' | 'left' = isRight ? 'right' : 'left';

  const [frame, setFrame] = useState<LiquidFrameState>(() => ({
    anchor: idleAnchor,
    edges:
      idleAnchor === 'right' ? [418, 392, 424, 386, 412] : [402, 428, 396, 434, 408],
    droplets:
      idleAnchor === 'right'
        ? [
            { x: 374, y: 158, r: 5.5, opacity: 0.9 },
            { x: 382, y: 192, r: 3, opacity: 0.75 },
          ]
        : [
            { x: 446, y: 158, r: 5.5, opacity: 0.9 },
            { x: 438, y: 192, r: 3, opacity: 0.75 },
          ],
    contentOpacity: 1,
  }));

  const surgeProgressRef = useRef(0);
  const sweepStartRef = useRef<number | null>(null);
  const activeSweepRef = useRef<{ dir: LiquidSweepDirection; mode: 'flip' | 'flood' }>({
    dir: null,
    mode: 'flip',
  });

  useEffect(() => {
    if (sweepDirection && activeSweepRef.current.dir !== sweepDirection) {
      sweepStartRef.current = performance.now();
    }
    if (!sweepDirection) {
      sweepStartRef.current = null;
    }
    activeSweepRef.current = { dir: sweepDirection, mode: sweepMode };
  }, [sweepDirection, sweepMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setFrame({
        anchor: idleAnchor,
        edges:
          idleAnchor === 'right' ? [418, 392, 424, 386, 412] : [402, 428, 396, 434, 408],
        droplets: [],
        contentOpacity: 1,
      });
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      const tSec = now * 0.001;
      const targetSurge = isSurging ? 1 : 0;
      surgeProgressRef.current += (targetSurge - surgeProgressRef.current) * 0.08;
      const surgePx = surgeProgressRef.current * 44;

      const { dir, mode } = activeSweepRef.current;

      if (dir && sweepStartRef.current !== null) {
        const duration = mode === 'flood' ? 1050 : 1200;
        const rawProgress = Math.min(1, (now - sweepStartRef.current) / duration);

        if (mode === 'flood') {
          // Slow viscous pour from current side (Right -> Left) flooding across the card like liquid on a floor
          const flow = easeInOutQuart(rawProgress);
          const arch = Math.sin(rawProgress * Math.PI);
          // Gravity effect: bottom (x4, x3) and lower belly (x2) flow ahead of top (x0)
          const baseRight = 415 - flow * 490;
          const edges: [number, number, number, number, number] = [
            baseRight + arch * 95 + Math.sin(tSec * 2.2) * 10,
            baseRight + arch * 28 + Math.cos(tSec * 2.0) * 14,
            baseRight - arch * 42 + Math.sin(tSec * 2.5 + 1.1) * 16,
            baseRight - arch * 88 + Math.cos(tSec * 2.1 + 2.0) * 14,
            baseRight - arch * 125 + Math.sin(tSec * 1.9 + 0.6) * 8,
          ];
          const clamped: [number, number, number, number, number] =
            dir === 'to-left'
              ? edges
              : [
                  820 - edges[0],
                  820 - edges[1],
                  820 - edges[2],
                  820 - edges[3],
                  820 - edges[4],
                ];

          const leadX = dir === 'to-left' ? clamped[3] : clamped[1];
          const droplets = [
            { x: leadX - (dir === 'to-left' ? 32 : -32), y: 245, r: 7, opacity: 0.92 * arch },
            { x: leadX - (dir === 'to-left' ? 54 : -54), y: 318, r: 4.5, opacity: 0.85 * arch },
            { x: leadX - (dir === 'to-left' ? 24 : -24), y: 412, r: 6, opacity: 0.9 * arch },
          ];
          setFrame({
            anchor: dir === 'to-left' ? 'right' : 'left',
            edges: clamped,
            droplets,
            contentOpacity: Math.max(0, 1 - rawProgress * 2.4),
          });
        } else {
          // Flip mode: 0..0.52 viscous pour floods across card; 0.52..1.0 settles softly to opposite side
          if (rawProgress <= 0.52) {
            const p = easeInOutQuart(rawProgress / 0.52);
            const arch = Math.sin((rawProgress / 0.52) * Math.PI);
            if (dir === 'to-left') {
              const base = 415 - p * 490;
              setFrame({
                anchor: 'right',
                edges: [
                  base + arch * 90,
                  base + arch * 24,
                  base - arch * 44,
                  base - arch * 88,
                  base - arch * 118,
                ],
                droplets: [
                  { x: base - arch * 68, y: 210, r: 6.5, opacity: 0.9 * arch },
                  { x: base - arch * 98, y: 350, r: 4.5, opacity: 0.85 * arch },
                ],
                contentOpacity: Math.max(0, 1 - p * 1.9),
              });
            } else {
              const base = 405 + p * 490;
              setFrame({
                anchor: 'left',
                edges: [
                  base - arch * 90,
                  base - arch * 24,
                  base + arch * 44,
                  base + arch * 88,
                  base + arch * 118,
                ],
                droplets: [
                  { x: base + arch * 68, y: 210, r: 6.5, opacity: 0.9 * arch },
                  { x: base + arch * 98, y: 350, r: 4.5, opacity: 0.85 * arch },
                ],
                contentOpacity: Math.max(0, 1 - p * 1.9),
              });
            }
          } else {
            const p = easeOutCubic((rawProgress - 0.52) / 0.48);
            const arch = Math.sin(((rawProgress - 0.52) / 0.48) * Math.PI);
            if (dir === 'to-left') {
              // Anchor is now Left (x=0), right edge settles gently from 880 -> 408
              const base = 880 - p * 472;
              setFrame({
                anchor: 'left',
                edges: [
                  base - arch * 36 + Math.sin(tSec * 1.4) * 6,
                  base + 22 - arch * 10 + Math.cos(tSec * 1.2) * 8,
                  base - 10 + arch * 18 + Math.sin(tSec * 1.5 + 1) * 9,
                  base + 26 + arch * 28 + Math.cos(tSec * 1.3 + 2) * 7,
                  base + 4 + arch * 20,
                ],
                droplets: [
                  { x: base + 38, y: 185, r: 5, opacity: 0.8 * p },
                  { x: base + 26, y: 222, r: 3, opacity: 0.7 * p },
                ],
                contentOpacity: p,
              });
            } else {
              // Anchor is now Right (x=820), left edge settles gently from -60 -> 412
              const base = -60 + p * 472;
              setFrame({
                anchor: 'right',
                edges: [
                  base + arch * 36 + Math.sin(tSec * 1.4) * 6,
                  base - 22 + arch * 10 + Math.cos(tSec * 1.2) * 8,
                  base + 10 - arch * 18 + Math.sin(tSec * 1.5 + 1) * 9,
                  base - 26 - arch * 28 + Math.cos(tSec * 1.3 + 2) * 7,
                  base - 4 - arch * 20,
                ],
                droplets: [
                  { x: base - 38, y: 185, r: 5, opacity: 0.8 * p },
                  { x: base - 26, y: 222, r: 3, opacity: 0.7 * p },
                ],
                contentOpacity: p,
              });
            }
          }
        }
      } else {
        // Gentle viscous idle liquid breathing
        const w0 = Math.sin(tSec * 0.95) * 9;
        const w1 = Math.sin(tSec * 1.15 + 1.2) * 15;
        const w2 = Math.cos(tSec * 0.85 + 2.1) * 16;
        const w3 = Math.sin(tSec * 1.05 + 3.4) * 14;
        const w4 = Math.cos(tSec * 0.9 + 0.5) * 8;

        if (idleAnchor === 'right') {
          const b = 412 - surgePx;
          setFrame({
            anchor: 'right',
            edges: [b + 10 + w0, b - 20 + w1, b + 14 + w2, b - 24 + w3, b - 4 + w4],
            droplets: [
              { x: b - 34 + w1 * 0.8, y: 162 + Math.sin(tSec * 1.3) * 5, r: 5.5, opacity: 0.9 },
              { x: b - 22 + w1 * 0.5, y: 196 + Math.cos(tSec * 1.1) * 4, r: 3, opacity: 0.72 },
            ],
            contentOpacity: 1,
          });
        } else {
          const b = 408 + surgePx;
          setFrame({
            anchor: 'left',
            edges: [b - 10 - w0, b + 20 - w1, b - 14 - w2, b + 24 - w3, b + 4 - w4],
            droplets: [
              { x: b + 34 - w1 * 0.8, y: 162 + Math.sin(tSec * 1.3) * 5, r: 5.5, opacity: 0.9 },
              { x: b + 22 - w1 * 0.5, y: 196 + Math.cos(tSec * 1.1) * 4, r: 3, opacity: 0.72 },
            ],
            contentOpacity: 1,
          });
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [idleAnchor, isSurging]);

  const liquidPath = buildSmoothWavePath(frame.anchor, frame.edges);

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#f4f5f7] px-4 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[540px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#b7ff00]/12 blur-[110px]"
      />

      <div className="relative z-10 w-full max-w-[820px] space-y-4">
        <div className="relative grid min-h-[540px] grid-cols-1 overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_26px_70px_-16px_rgba(15,23,42,0.16)] md:grid-cols-2">
          {/* Form Pane (white surface, interactive layer) */}
          <section
            className={cn(
              'relative z-10 flex flex-col justify-center bg-transparent px-7 py-9 sm:px-11 sm:py-11',
              isRight ? 'order-2 md:order-1 md:pr-14' : 'order-2 md:order-2 md:pl-14',
            )}
          >
            <div className="mx-auto w-full max-w-[305px] space-y-6">
              <div>
                <h1 className="text-[28px] font-extrabold leading-[1.12] tracking-[-0.03em] text-[#111214] sm:text-[31px]">
                  {title}
                </h1>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#6b7280]">
                  {description}
                </p>
              </div>

              <div className="liquid-auth-form">{children}</div>
            </div>
          </section>

          {/* Hero Content Column (transparent on desktop so unified SVG at z-20 forms the seamless liquid shape) */}
          <aside
            className={cn(
              'relative z-30 flex min-h-[210px] flex-col justify-between px-8 py-8 sm:px-10 sm:py-10 md:min-h-[540px]',
              isRight
                ? 'order-1 md:order-2 md:pl-12 pointer-events-none'
                : 'order-1 md:order-1 md:pr-12 pointer-events-none',
            )}
          >
            {/* Mobile-only gradient fill; desktop uses seamless full-card SVG pool */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 md:hidden"
              style={{
                background:
                  'linear-gradient(155deg, #c6ff1a 0%, #b5ff00 48%, #9ef000 100%)',
              }}
            />
            <div
              className="relative z-10 transition-opacity duration-200"
              style={{ opacity: frame.contentOpacity }}
            >
              <BrandMark />

              <div className="mt-8 md:mt-16">
                <h2 className="whitespace-pre-line text-[30px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#111214] sm:text-[38px]">
                  {heroTitle}
                </h2>
                <p className="mt-2.5 max-w-[235px] text-[13.5px] font-medium leading-snug text-[#1f2606]/75">
                  {heroSubtitle}
                </p>
                <div className="mt-5 h-px w-44 bg-[#111214]/12" aria-hidden="true" />
              </div>
            </div>

            {/* Bottom 3D Glossy Liquid Spheres */}
            <div
              aria-hidden="true"
              className="pointer-events-none relative mt-6 hidden h-32 w-full transition-opacity duration-200 md:block"
              style={{ opacity: frame.contentOpacity }}
            >
              <div
                className="animate-liquid-sphere-slow absolute -bottom-12 left-4 z-[5] h-24 w-24 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ebff94 0%, #b7ff00 48%, #82cf00 90%)',
                  boxShadow: '0 18px 30px -8px rgba(84, 138, 0, 0.36)',
                }}
              />
              <div
                className="animate-liquid-sphere absolute -bottom-16 left-1/2 z-10 h-44 w-44 -translate-x-1/2 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 32% 26%, #f0ffaa 0%, #baff00 44%, #82d400 84%, #6cb500 100%)',
                  boxShadow: '0 22px 42px -10px rgba(78, 130, 0, 0.45)',
                }}
              />
              <div
                className="animate-liquid-sphere-slow absolute -bottom-12 right-3 z-[5] h-24 w-24 rounded-full"
                style={{
                  animationDelay: '1.6s',
                  background:
                    'radial-gradient(circle at 32% 28%, #ebff94 0%, #b7ff00 48%, #82cf00 90%)',
                  boxShadow: '0 18px 30px -8px rgba(84, 138, 0, 0.36)',
                }}
              />
            </div>
          </aside>

          {/* Unified Seamless Full-Card Viscous Liquid SVG Layer (Desktop) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 820 540"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 z-20 hidden h-full w-full md:block"
          >
            <defs>
              <linearGradient id="cms-liquid-pool" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#c7ff1a" />
                <stop offset="52%" stopColor="#b5ff00" />
                <stop offset="100%" stopColor="#9df000" />
              </linearGradient>
              <radialGradient id="cms-liquid-drop" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#ecff9c" />
                <stop offset="75%" stopColor="#b5ff00" />
                <stop offset="100%" stopColor="#93e300" />
              </radialGradient>
            </defs>

            <path d={liquidPath} fill="url(#cms-liquid-pool)" />

            {frame.droplets.map((drop, index) => (
              <circle
                key={index}
                cx={drop.x}
                cy={drop.y}
                r={drop.r}
                fill="url(#cms-liquid-drop)"
                opacity={drop.opacity}
              />
            ))}
          </svg>
        </div>

        {footer ? (
          <div className="text-center text-xs font-medium text-[#6b7280]">{footer}</div>
        ) : null}
      </div>
    </main>
  );
}

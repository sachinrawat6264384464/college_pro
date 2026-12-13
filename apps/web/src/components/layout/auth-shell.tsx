'use client';

import type { ReactNode } from 'react';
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
}: AuthShellProps) {
  const isRight = liquidSide === 'right';

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#f4f5f7] px-4 py-10">
      {/* Subtle ambient glow behind the split card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[540px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#b7ff00]/12 blur-[110px]"
      />

      <div className="relative z-10 w-full max-w-[820px] space-y-4">
        <div className="relative grid min-h-[540px] grid-cols-1 overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_26px_70px_-16px_rgba(15,23,42,0.16)] md:grid-cols-2">
          {/* Form Pane (z-[5] so the curved liquid edge overlaps from z-20 smoothly) */}
          <section
            className={cn(
              'relative z-[5] flex flex-col justify-center bg-white px-7 py-9 sm:px-11 sm:py-11',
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

          {/* Liquid Accent Pane (z-20 so curved S-wave SVG renders cleanly above white pane) */}
          <aside
            className={cn(
              'relative z-20 flex min-h-[210px] flex-col justify-between overflow-visible px-8 py-8 transition-transform duration-300 ease-out sm:px-10 sm:py-10 md:min-h-[540px]',
              isRight
                ? 'order-1 md:order-2 md:pl-12 animate-liquid-enter-right'
                : 'order-1 md:order-1 md:pr-12 animate-liquid-enter-left',
              isSurging && (isRight ? '-translate-x-5' : 'translate-x-5'),
            )}
            style={{
              background:
                'linear-gradient(155deg, #c6ff1a 0%, #b5ff00 48%, #9ef000 100%)',
            }}
          >
            {/* Organic Morphing Liquid SVG S-Wave Edge */}
            {isRight ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 110 540"
                preserveAspectRatio="none"
                className="animate-liquid-wave pointer-events-none absolute -left-[68px] top-0 z-20 hidden h-full w-[76px] md:block"
              >
                <path
                  d="M110,0 L74,0 C24,52 18,128 52,208 C82,278 14,358 34,448 C46,496 62,524 72,540 L110,540 Z"
                  fill="#bdff0a"
                />
                <path
                  d="M110,0 L86,0 C40,56 32,130 66,208 C94,274 30,360 48,448 C58,496 72,524 82,540 L110,540 Z"
                  fill="#b5ff00"
                  opacity="0.72"
                />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 110 540"
                preserveAspectRatio="none"
                className="animate-liquid-wave-left pointer-events-none absolute -right-[68px] top-0 z-20 hidden h-full w-[76px] md:block"
              >
                <path
                  d="M0,0 L36,0 C86,52 92,128 58,208 C28,278 96,358 76,448 C64,496 48,524 38,540 L0,540 Z"
                  fill="#bdff0a"
                />
                <path
                  d="M0,0 L24,0 C70,56 78,130 44,208 C16,274 80,360 62,448 C52,496 38,524 28,540 L0,540 Z"
                  fill="#b5ff00"
                  opacity="0.72"
                />
              </svg>
            )}

            {/* Floating Liquid Splash Droplets along S-curve */}
            <span
              aria-hidden="true"
              className={cn(
                'animate-liquid-droplet pointer-events-none absolute top-[29%] z-30 hidden h-3 w-5 rounded-full md:block',
                isRight ? '-left-[64px]' : '-right-[64px]',
              )}
              style={{
                background: 'radial-gradient(circle at 35% 35%, #ecff9c 0%, #b5ff00 72%)',
                boxShadow: '0 4px 10px rgba(132, 204, 22, 0.35)',
              }}
            />
            <span
              aria-hidden="true"
              className={cn(
                'animate-liquid-droplet pointer-events-none absolute top-[35%] z-30 hidden h-2 w-2 rounded-full md:block',
                isRight ? '-left-[42px]' : '-right-[42px]',
              )}
              style={{
                animationDelay: '1.1s',
                background: '#b7ff00',
              }}
            />

            {/* Top Brand + Display Greeting */}
            <div className="relative z-10">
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

            {/* Bottom 3D Glossy Liquid Spheres (center sphere in front at z-10) */}
            <div
              aria-hidden="true"
              className="pointer-events-none relative mt-6 hidden h-32 w-full md:block"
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

          {/* True Wavy Liquid Sweep Curtain (Right -> Left or Left -> Right) */}
          {sweepDirection ? (
            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-y-0 z-30 flex w-[135%]',
                sweepDirection === 'to-left'
                  ? 'right-0 animate-liquid-sweep-left flex-row'
                  : 'left-0 animate-liquid-sweep-right flex-row-reverse',
              )}
            >
              {/* Wavy SVG leading edge */}
              <svg
                viewBox="0 0 140 540"
                preserveAspectRatio="none"
                className={cn(
                  'h-full w-[120px] shrink-0',
                  sweepDirection === 'to-right' && '-scale-x-100',
                )}
              >
                <path
                  d="M140,0 L86,0 C20,66 10,145 58,225 C98,292 14,376 42,462 C54,500 72,525 84,540 L140,540 Z"
                  fill="#b9ff00"
                />
                <circle cx="38" cy="182" r="8" fill="#c3ff1e" />
                <circle cx="24" cy="240" r="4.5" fill="#b9ff00" />
                <circle cx="46" cy="390" r="6" fill="#c3ff1e" />
              </svg>
              {/* Solid liquid body trailing behind the curved wave */}
              <div
                className="h-full flex-1"
                style={{
                  background:
                    'linear-gradient(155deg, #c6ff1a 0%, #b5ff00 48%, #9ef000 100%)',
                }}
              />
            </div>
          ) : null}
        </div>

        {footer ? (
          <div className="text-center text-xs font-medium text-[#6b7280]">{footer}</div>
        ) : null}
      </div>
    </main>
  );
}

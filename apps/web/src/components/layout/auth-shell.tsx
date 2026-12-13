'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  liquidSide?: 'right' | 'left';
  heroTitle?: string;
  heroSubtitle?: string;
  isSweeping?: boolean;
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
  isSweeping = false,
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
        <div className="relative grid min-h-[530px] grid-cols-1 overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_26px_70px_-16px_rgba(15,23,42,0.16)] md:grid-cols-2">
          {/* Form Pane */}
          <section
            className={cn(
              'relative z-10 flex flex-col justify-center bg-white px-7 py-9 sm:px-11 sm:py-11',
              isRight ? 'order-2 md:order-1 md:pr-12' : 'order-2 md:order-2 md:pl-12',
            )}
          >
            <div className="mx-auto w-full max-w-[310px] space-y-6">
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

          {/* Liquid Accent Pane */}
          <aside
            className={cn(
              'relative flex min-h-[210px] flex-col justify-between overflow-visible px-8 py-8 sm:px-10 sm:py-10 md:min-h-[530px]',
              isRight
                ? 'order-1 md:order-2 animate-liquid-enter-right'
                : 'order-1 md:order-1 animate-liquid-enter-left',
            )}
            style={{
              background:
                'linear-gradient(155deg, #c6ff1a 0%, #b5ff00 48%, #9ef000 100%)',
            }}
          >
            {/* Organic Morphing Liquid SVG Edge overlapping white pane on desktop */}
            {isRight ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 90 540"
                preserveAspectRatio="none"
                className="animate-liquid-wave pointer-events-none absolute -left-[46px] top-0 z-20 hidden h-full w-[54px] md:block"
              >
                <path
                  d="M90,0 L42,0 C12,72 52,144 26,222 C4,288 48,370 22,452 C8,494 26,522 36,540 L90,540 Z"
                  fill="#b7ff00"
                />
                <path
                  d="M90,0 L56,0 C28,74 64,148 39,224 C18,288 60,370 34,452 C22,492 38,522 48,540 L90,540 Z"
                  fill="#aeff00"
                  opacity="0.6"
                />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 90 540"
                preserveAspectRatio="none"
                className="animate-liquid-wave-left pointer-events-none absolute -right-[46px] top-0 z-20 hidden h-full w-[54px] md:block"
              >
                <path
                  d="M0,0 L48,0 C78,72 38,144 64,222 C86,288 42,370 68,452 C82,494 64,522 54,540 L0,540 Z"
                  fill="#b7ff00"
                />
                <path
                  d="M0,0 L34,0 C62,74 26,148 51,224 C72,288 30,370 56,452 C68,492 52,522 42,540 L0,540 Z"
                  fill="#aeff00"
                  opacity="0.6"
                />
              </svg>
            )}

            {/* Floating Liquid Splash Droplets */}
            <span
              aria-hidden="true"
              className={cn(
                'animate-liquid-droplet pointer-events-none absolute top-[32%] z-20 hidden h-2.5 w-5 rounded-full md:block',
                isRight ? '-left-[62px]' : '-right-[62px]',
              )}
              style={{
                background: 'radial-gradient(circle at 35% 35%, #e6ff8a 0%, #b5ff00 72%)',
                boxShadow: '0 4px 10px rgba(132, 204, 22, 0.35)',
              }}
            />
            <span
              aria-hidden="true"
              className={cn(
                'animate-liquid-droplet pointer-events-none absolute top-[37%] z-20 hidden h-2 w-2 rounded-full md:block',
                isRight ? '-left-[38px]' : '-right-[38px]',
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
                <h2 className="whitespace-pre-line text-[30px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#111214] sm:text-[37px]">
                  {heroTitle}
                </h2>
                <p className="mt-2.5 max-w-[230px] text-[13.5px] font-medium leading-snug text-[#1f2606]/75">
                  {heroSubtitle}
                </p>
                <div className="mt-5 h-px w-44 bg-[#111214]/12" aria-hidden="true" />
              </div>
            </div>

            {/* Bottom 3D Glossy Liquid Spheres */}
            <div
              aria-hidden="true"
              className="pointer-events-none relative mt-6 hidden h-32 w-full md:block"
            >
              <div
                className="animate-liquid-sphere-slow absolute -bottom-14 left-3 h-24 w-24 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ebff94 0%, #b7ff00 48%, #82cf00 90%)',
                  boxShadow: '0 18px 30px -8px rgba(84, 138, 0, 0.38)',
                }}
              />
              <div
                className="animate-liquid-sphere absolute -bottom-16 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 32% 26%, #f0ffaa 0%, #baff00 44%, #82d400 84%, #6cb500 100%)',
                  boxShadow: '0 22px 42px -10px rgba(78, 130, 0, 0.45)',
                }}
              />
              <div
                className="animate-liquid-sphere-slow absolute -bottom-14 right-2 h-24 w-24 rounded-full"
                style={{
                  animationDelay: '1.6s',
                  background:
                    'radial-gradient(circle at 32% 28%, #ebff94 0%, #b7ff00 48%, #82cf00 90%)',
                  boxShadow: '0 18px 30px -8px rgba(84, 138, 0, 0.38)',
                }}
              />
            </div>
          </aside>

          {/* Optional Sweep Overlay when switching modes */}
          {isSweeping ? (
            <div
              aria-hidden="true"
              className="animate-liquid-sweep pointer-events-none absolute inset-0 z-30 origin-center rounded-[28px]"
              style={{
                background:
                  'linear-gradient(135deg, #c6ff1a 0%, #b5ff00 50%, #9ef000 100%)',
              }}
            />
          ) : null}
        </div>

        {footer ? (
          <div className="text-center text-xs font-medium text-[#6b7280]">{footer}</div>
        ) : null}
      </div>
    </main>
  );
}

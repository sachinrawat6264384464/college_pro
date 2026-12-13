'use client';

import { useEffect, useState } from 'react';
import { useUiStore } from '@/stores/ui-store';

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Generates a closed C1-smooth organic blob path centered at (cx, cy) so the
 * lime liquid parts from the center and scatters outward toward all 4 corners.
 */
function buildOrganicCenterBlob(cx: number, cy: number, rx: number, ry: number, phase: number): string {
  const count = 12;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const theta = (i / count) * Math.PI * 2;
    const ripple =
      1 +
      0.11 * Math.sin(theta * 4 + phase) +
      0.06 * Math.cos(theta * 3 - phase * 1.4);
    pts.push({
      x: cx + Math.cos(theta) * rx * ripple,
      y: cy + Math.sin(theta) * ry * ripple,
    });
  }

  // Smooth closed quadratic midpoint spline
  const last = pts[count - 1]!;
  const first = pts[0]!;
  let d = `M ${((last.x + first.x) / 2).toFixed(1)},${((last.y + first.y) / 2).toFixed(1)}`;
  for (let i = 0; i < count; i += 1) {
    const curr = pts[i]!;
    const next = pts[(i + 1) % count]!;
    const midX = ((curr.x + next.x) / 2).toFixed(1);
    const midY = ((curr.y + next.y) / 2).toFixed(1);
    d += ` Q ${curr.x.toFixed(1)},${curr.y.toFixed(1)} ${midX},${midY}`;
  }
  return `${d} Z`;
}

export function LiquidDisperseReveal() {
  const active = useUiStore((state) => state.postLoginLiquidReveal);
  const clear = useUiStore((state) => state.clearPostLoginLiquidReveal);

  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!active) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      clear();
      return;
    }

    const duration = 1200;
    const started = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / duration);
      setProgress(p);
      setPhase(p * Math.PI * 1.6);

      if (p < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        clear();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, clear]);

  if (!active) {
    return null;
  }

  const eased = easeInOutCubic(progress);
  const rx = 70 + eased * 820;
  const ry = 55 + eased * 620;
  const holePath = buildOrganicCenterBlob(600, 400, rx, ry, phase);
  const overlayOpacity = progress > 0.78 ? Math.max(0, 1 - (progress - 0.78) / 0.22) : 1;

  // Splash droplets flying gently outward from the parting center toward all 4 sides
  const droplets = [
    { x: 600 - (140 + eased * 520), y: 400 - (80 + eased * 320), r: 16 * (1 - eased * 0.45) },
    { x: 600 + (150 + eased * 510), y: 400 - (95 + eased * 310), r: 14 * (1 - eased * 0.45) },
    { x: 600 - (165 + eased * 500), y: 400 + (100 + eased * 300), r: 15 * (1 - eased * 0.45) },
    { x: 600 + (160 + eased * 520), y: 400 + (85 + eased * 315), r: 18 * (1 - eased * 0.45) },
    { x: 600, y: 400 - (120 + eased * 340), r: 11 * (1 - eased * 0.4) },
    { x: 600, y: 400 + (120 + eased * 340), r: 11 * (1 - eased * 0.4) },
  ];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      style={{ opacity: overlayOpacity }}
    >
      <svg
        viewBox="0 0 1200 800"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="cms-disperse-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#c7ff1a" />
            <stop offset="50%" stopColor="#b5ff00" />
            <stop offset="100%" stopColor="#9df000" />
          </linearGradient>
          <mask id="cms-disperse-mask">
            <rect x="0" y="0" width="1200" height="800" fill="white" />
            <path d={holePath} fill="black" />
          </mask>
        </defs>

        <rect
          x="0"
          y="0"
          width="1200"
          height="800"
          fill="url(#cms-disperse-grad)"
          mask="url(#cms-disperse-mask)"
        />

        {droplets.map((d, idx) => (
          <circle
            key={idx}
            cx={d.x}
            cy={d.y}
            r={Math.max(0, d.r)}
            fill="url(#cms-disperse-grad)"
            opacity={0.9 * (1 - progress * 0.5)}
          />
        ))}
      </svg>
    </div>
  );
}

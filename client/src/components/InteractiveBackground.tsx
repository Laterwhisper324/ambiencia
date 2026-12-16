import React, { useEffect, useRef } from 'react';

export const InteractiveBackground: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined' || !window.matchMedia) return;

    const pointerFineMq = window.matchMedia('(pointer: fine)');
    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

    let rafId: number | null = null;
    let latestX = -1000;
    let latestY = -1000;
    let active = false;

    const flushCoords = () => {
      rafId = null;
      el.style.setProperty('--pointer-x', `${latestX}px`);
      el.style.setProperty('--pointer-y', `${latestY}px`);
    };

    const handlePointerMove = (e: PointerEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushCoords);
      }
    };

    const handlePointerLeave = () => {
      latestX = -1000;
      latestY = -1000;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushCoords);
      }
    };

    const syncListener = () => {
      const shouldEnable = pointerFineMq.matches && !reducedMotionMq.matches;
      if (shouldEnable && !active) {
        active = true;
        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        window.addEventListener('pointerleave', handlePointerLeave, { passive: true });
      } else if (!shouldEnable && active) {
        active = false;
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerleave', handlePointerLeave);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        el.style.setProperty('--pointer-x', '-1000px');
        el.style.setProperty('--pointer-y', '-1000px');
      }
    };

    syncListener();
    pointerFineMq.addEventListener('change', syncListener);
    reducedMotionMq.addEventListener('change', syncListener);

    return () => {
      pointerFineMq.removeEventListener('change', syncListener);
      reducedMotionMq.removeEventListener('change', syncListener);
      if (active) {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerleave', handlePointerLeave);
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      aria-hidden="true"
    >
      <div className="absolute inset-0 escannord-dots-base" />
      <div className="absolute inset-0 escannord-dots-glow" />
      <div className="absolute inset-0 escannord-ambient-glow" />
    </div>
  );
};

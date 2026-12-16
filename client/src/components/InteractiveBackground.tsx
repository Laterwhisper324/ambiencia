import React, { useEffect, useRef } from 'react';

/**
 * Fundo monocromatico sutil com grade de pontos em --border.
 * Respeita prefers-reduced-motion e ativa resposta discreta apenas em pointer: fine.
 */
export const InteractiveBackground: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (prefersReducedMotion || !hasFinePointer) {
      return;
    }

    let rafId = 0;
    let pendingX = -400;
    let pendingY = -400;
    let pendingActive = 0;

    const flush = () => {
      rafId = 0;
      el.style.setProperty('--mouse-x', `${pendingX}px`);
      el.style.setProperty('--mouse-y', `${pendingY}px`);
      el.style.setProperty('--mouse-active', String(pendingActive));
    };

    const scheduleFlush = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      pendingActive = 1;
      scheduleFlush();
    };

    const handleMouseLeave = () => {
      pendingActive = 0;
      scheduleFlush();
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-bg-base"
    >
      <div className="absolute inset-0 mono-grid-dots opacity-40" />
      <div className="absolute inset-0 mono-grid-pointer" />
    </div>
  );
};

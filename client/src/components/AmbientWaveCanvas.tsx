import React, { useEffect, useRef } from 'react';

interface AmbientWaveCanvasProps {
  isPlaying: boolean;
  className?: string;
}

/**
 * Visualizador atmosferico monocromatico minimalista (inspirado em ReactBits / Skiper UI).
 * Roda em rAF leve, pausa automaticamente quando a aba fica oculta ou sob prefers-reduced-motion.
 */
export const AmbientWaveCanvas: React.FC<AmbientWaveCanvasProps> = ({
  isPlaying,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inkRgbRaw =
      getComputedStyle(document.documentElement).getPropertyValue('--ink-rgb').trim() || '255 255 255';
    const inkRgbComma = inkRgbRaw.split(/\s+/).join(', ');
    let rafId = 0;
    let phase = 0;
    let currentAmp = isPlaying ? 14 : 3;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const drawFrame = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const targetAmp = isPlaying ? 14 : 3;
      currentAmp += (targetAmp - currentAmp) * 0.06;

      const waves = [
        { freq: 0.012, speed: 0.025, alpha: isPlaying ? 0.34 : 0.14, scale: 1 },
        { freq: 0.021, speed: -0.018, alpha: isPlaying ? 0.18 : 0.08, scale: 0.65 },
        { freq: 0.007, speed: 0.012, alpha: isPlaying ? 0.12 : 0.05, scale: 1.3 },
      ];

      for (const wave of waves) {
        ctx.beginPath();
        ctx.strokeStyle = `rgb(${inkRgbComma} / ${wave.alpha})`;
        ctx.lineWidth = 1;
        const midY = h / 2;
        for (let x = 0; x <= w; x += 6) {
          const envelope = Math.sin((x / Math.max(1, w)) * Math.PI);
          const y =
            midY +
            Math.sin(x * wave.freq + phase * (wave.speed / 0.02)) *
              currentAmp *
              wave.scale *
              envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };

    if (prefersReduced) {
      drawFrame();
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    const tick = () => {
      if (!document.hidden) {
        phase += isPlaying ? 0.032 : 0.009;
        drawFrame();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full h-14 block pointer-events-none ${className}`}
    />
  );
};

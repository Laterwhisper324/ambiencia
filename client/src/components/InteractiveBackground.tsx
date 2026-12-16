import React, { useEffect, useRef } from 'react';

interface GridCell {
  col: number;
  row: number;
  corner: 'tl' | 'br';
  diagDist: number;
  baseAlpha: number;
  energy: number;
  fillEnergy: number;
  /** Celulas da fronteira podem alternar visibilidade suavemente em cliques de menu */
  isFrontier: boolean;
  visibility: number;
  targetVisibility: number;
}

interface WavePulse {
  originCorner: 'tl' | 'br' | 'both';
  kind: 'hover' | 'click';
  startTime: number;
  durationMs: number;
  maxDist: number;
  seedOffset: number;
}

const CELL_SIZE = 32;

const MENU_SELECTOR =
  'header button, nav button, aside button, [data-scene-pad="true"], [data-menu-reactive="true"]';

function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x + 37, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function buildCornerCells(cols: number, rows: number, layoutSeed: number): GridCell[] {
  const cells: GridCell[] = [];
  const used = new Set<string>();

  // Escala dos clusters proporcional ao viewport (inspirado na grade arquitetonica do anexo)
  const tlMaxCols = Math.min(16, Math.max(9, Math.round(cols * 0.34)));
  const tlMaxRows = Math.min(15, Math.max(8, Math.round(rows * 0.56)));

  for (let r = 0; r < tlMaxRows; r++) {
    for (let c = 0; c < tlMaxCols; c++) {
      const nx = c / tlMaxCols;
      const ny = r / tlMaxRows;
      // Curva concava de escada diagonal no canto superior esquerdo
      const dist = nx * 0.92 + ny * 0.92;
      const noise = hash2d(c, r, 11);

      const inCore = dist < 0.72 + noise * 0.24;
      const isOutlier = !inCore && dist < 1.08 && noise > 0.87;
      if (!inCore && !isOutlier) continue;

      // Alguns vazios organicos na borda externa para lembrar o recorte da referencia
      if (dist > 0.58 && noise < 0.26) continue;

      const key = `${c}:${r}`;
      if (used.has(key)) continue;
      used.add(key);

      const isFrontier = isOutlier || dist > 0.56;
      const initialVis = isFrontier && hash2d(c, r, layoutSeed) < 0.22 ? 0.15 : 1;

      cells.push({
        col: c,
        row: r,
        corner: 'tl',
        diagDist: c + r,
        baseAlpha: Math.max(0.16, 0.32 - dist * 0.14),
        energy: 0,
        fillEnergy: 0,
        isFrontier,
        visibility: initialVis,
        targetVisibility: initialVis,
      });
    }
  }

  const brMaxCols = Math.min(15, Math.max(9, Math.round(cols * 0.32)));
  const brMaxRows = Math.min(14, Math.max(8, Math.round(rows * 0.52)));

  for (let dr = 0; dr < brMaxRows; dr++) {
    for (let dc = 0; dc < brMaxCols; dc++) {
      const c = cols - 1 - dc;
      const r = rows - 1 - dr;
      if (c < 0 || r < 0) continue;

      const nx = dc / brMaxCols;
      const ny = dr / brMaxRows;
      const dist = nx * 0.94 + ny * 0.92;
      const noise = hash2d(dc, dr, 29);

      const inCore = dist < 0.7 + noise * 0.24;
      const isOutlier = !inCore && dist < 1.08 && noise > 0.88;
      if (!inCore && !isOutlier) continue;
      if (dist > 0.55 && noise < 0.28) continue;

      const key = `${c}:${r}`;
      if (used.has(key)) continue;
      used.add(key);

      const isFrontier = isOutlier || dist > 0.54;
      const initialVis = isFrontier && hash2d(dc, dr, layoutSeed + 7) < 0.22 ? 0.15 : 1;

      cells.push({
        col: c,
        row: r,
        corner: 'br',
        diagDist: dc + dr,
        baseAlpha: Math.max(0.16, 0.32 - dist * 0.14),
        energy: 0,
        fillEnergy: 0,
        isFrontier,
        visibility: initialVis,
        targetVisibility: initialVis,
      });
    }
  }

  return cells;
}

/**
 * Fundo arquitetonico monocromatico em grade de quadrados nos cantos (topo-esquerdo e inferior-direito).
 * Sem efeito de mouse/spotlight: reage exclusivamente a hover e clique nos menus e cenas.
 * Roda em <canvas> com 0% CPU quando em repouso e respeita prefers-reduced-motion.
 */
export const InteractiveBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inkRgbRaw =
      getComputedStyle(document.documentElement).getPropertyValue('--ink-rgb').trim() ||
      '255 255 255';
    const inkChannels = inkRgbRaw.split(/\s+/).join(' ');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let layoutSeed = 3;
    let cells: GridCell[] = [];
    let waves: WavePulse[] = [];
    let rafId = 0;
    let lastFrameTs = 0;
    let lastHoveredTarget: Element | null = null;
    let lastHoverEmitAt = 0;

    const rebuildGrid = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cols = Math.ceil(width / CELL_SIZE);
      const rows = Math.ceil(height / CELL_SIZE);
      cells = buildCornerCells(cols, rows, layoutSeed);
      render(performance.now(), 0);
    };

    const render = (now: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);

      // Atualiza ondas ativas (desaceleracao exponencial ease-out)
      const activeWaves: WavePulse[] = [];
      for (const w of waves) {
        const elapsed = now - w.startTime;
        if (elapsed <= w.durationMs) {
          activeWaves.push(w);
        }
      }
      waves = activeWaves;

      let hasMotion = waves.length > 0;

      for (const cell of cells) {
        // Suaviza transicao de visibilidade das celulas de fronteira
        const visDiff = cell.targetVisibility - cell.visibility;
        if (Math.abs(visDiff) > 0.005) {
          cell.visibility += visDiff * Math.min(1, dtSec * 8 || 1);
          hasMotion = true;
        } else {
          cell.visibility = cell.targetVisibility;
        }

        // Calcula excitacao pelas ondas ativas
        let targetEnergy = 0;
        let targetFill = 0;

        for (const w of waves) {
          if (w.originCorner !== 'both' && w.originCorner !== cell.corner) continue;
          const progress = Math.min(1, Math.max(0, (now - w.startTime) / w.durationMs));
          // Curva ease-out forte (1 - (1 - t)^3)
          const eased = 1 - Math.pow(1 - progress, 3);
          const waveFront = eased * w.maxDist;
          const bandWidth = w.kind === 'click' ? 3.2 : 2.6;
          const delta = Math.abs(cell.diagDist - waveFront);

          if (delta < bandWidth) {
            const bandFactor = 1 - delta / bandWidth;
            const fadeOut = 1 - progress * 0.72;
            const sparkle = 0.65 + 0.35 * hash2d(cell.col, cell.row, w.seedOffset);
            const intensity = bandFactor * fadeOut * sparkle;

            if (w.kind === 'click') {
              targetEnergy = Math.max(targetEnergy, intensity * 0.78);
              targetFill = Math.max(targetFill, intensity * 0.14);
            } else {
              targetEnergy = Math.max(targetEnergy, intensity * 0.42);
              targetFill = Math.max(targetFill, intensity * 0.06);
            }
          }
        }

        // Decaimento suave sem saltos
        if (targetEnergy > cell.energy) {
          cell.energy += (targetEnergy - cell.energy) * Math.min(1, dtSec * 18 || 1);
        } else {
          cell.energy *= Math.pow(0.06, dtSec);
          if (cell.energy < 0.004) cell.energy = 0;
        }

        if (targetFill > cell.fillEnergy) {
          cell.fillEnergy += (targetFill - cell.fillEnergy) * Math.min(1, dtSec * 16 || 1);
        } else {
          cell.fillEnergy *= Math.pow(0.05, dtSec);
          if (cell.fillEnergy < 0.002) cell.fillEnergy = 0;
        }

        if (cell.energy > 0 || cell.fillEnergy > 0) {
          hasMotion = true;
        }

        const x = cell.col * CELL_SIZE + 0.5;
        const y = cell.row * CELL_SIZE + 0.5;
        const size = CELL_SIZE;

        const strokeAlpha = Math.min(0.88, (cell.baseAlpha + cell.energy) * cell.visibility);
        const fillAlpha = Math.min(0.18, cell.fillEnergy * cell.visibility);

        if (fillAlpha > 0.002) {
          ctx.fillStyle = `rgb(${inkChannels} / ${fillAlpha.toFixed(3)})`;
          ctx.fillRect(x, y, size, size);
        }

        if (strokeAlpha > 0.01) {
          ctx.strokeStyle = `rgb(${inkChannels} / ${strokeAlpha.toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, size, size);
        }
      }

      if (hasMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      const dtSec = lastFrameTs > 0 ? Math.min(0.05, (now - lastFrameTs) / 1000) : 0.016;
      lastFrameTs = now;
      render(now, dtSec);
    };

    const ensureAnimating = () => {
      if (!rafId && !document.hidden) {
        lastFrameTs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const triggerReaction = (kind: 'hover' | 'click', target: Element) => {
      const rect = target.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const isBottomRightBias = centerX > width * 0.55 && centerY > height * 0.45;
      const originCorner: 'tl' | 'br' | 'both' =
        kind === 'click' ? 'both' : isBottomRightBias ? 'br' : 'tl';

      if (prefersReducedMotion) {
        if (kind === 'click') {
          layoutSeed += 1;
          for (const cell of cells) {
            if (cell.isFrontier) {
              const h = hash2d(cell.col, cell.row, layoutSeed);
              cell.visibility = h < 0.25 ? 0.15 : 1;
              cell.targetVisibility = cell.visibility;
            }
          }
          render(performance.now(), 0);
        }
        return;
      }

      layoutSeed += kind === 'click' ? 1 : 0;

      // Ao clicar em um menu, algumas celulas da fronteira se reconfiguram suavemente
      if (kind === 'click') {
        for (const cell of cells) {
          if (cell.isFrontier) {
            const h = hash2d(cell.col, cell.row, layoutSeed);
            cell.targetVisibility = h < 0.26 ? 0.12 : 1;
          }
        }
      }

      const now = performance.now();
      waves.push({
        originCorner,
        kind,
        startTime: now,
        durationMs: kind === 'click' ? 460 : 280,
        maxDist: kind === 'click' ? 22 : 16,
        seedOffset: layoutSeed + Math.floor(now % 97),
      });

      // Mantem no maximo 4 ondas simultaneas para performance constante
      if (waves.length > 4) {
        waves.shift();
      }

      ensureAnimating();
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = (e.target as Element | null)?.closest(MENU_SELECTOR);
      if (!target || target === lastHoveredTarget) return;
      lastHoveredTarget = target;

      const now = performance.now();
      if (now - lastHoverEmitAt < 90) return;
      lastHoverEmitAt = now;

      triggerReaction('hover', target);
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (!lastHoveredTarget) return;
      const related = e.relatedTarget as Element | null;
      if (!related || !lastHoveredTarget.contains(related)) {
        lastHoveredTarget = null;
      }
    };

    const handleClick = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest(MENU_SELECTOR);
      if (!target) return;
      triggerReaction('click', target);
    };

    rebuildGrid();

    window.addEventListener('resize', rebuildGrid, { passive: true });
    document.addEventListener('pointerover', handlePointerOver, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    document.addEventListener('click', handleClick, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', rebuildGrid);
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('click', handleClick);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-bg-base"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};

import React, { useEffect, useRef } from 'react';

interface GridCell {
  col: number;
  row: number;
  corner: 'tl' | 'br';
  diagDist: number;
  baseAlpha: number;
  /** Brilho individual ao passar/repousar o cursor sobre o quadrado (referencia Render) */
  hoverGlow: number;
  /** Energia da onda disparada ao clicar/passar o mouse nos menus */
  waveEnergy: number;
  waveFill: number;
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

function buildCornerCells(
  cols: number,
  rows: number,
  layoutSeed: number
): { cells: GridCell[]; byKey: Map<string, GridCell> } {
  const cells: GridCell[] = [];
  const byKey = new Map<string, GridCell>();

  const tlMaxCols = Math.min(16, Math.max(9, Math.round(cols * 0.34)));
  const tlMaxRows = Math.min(15, Math.max(8, Math.round(rows * 0.56)));

  for (let r = 0; r < tlMaxRows; r++) {
    for (let c = 0; c < tlMaxCols; c++) {
      const nx = c / tlMaxCols;
      const ny = r / tlMaxRows;
      const dist = nx * 0.92 + ny * 0.92;
      const noise = hash2d(c, r, 11);

      const inCore = dist < 0.72 + noise * 0.24;
      const isOutlier = !inCore && dist < 1.08 && noise > 0.87;
      if (!inCore && !isOutlier) continue;
      if (dist > 0.58 && noise < 0.26) continue;

      const key = `${c}:${r}`;
      if (byKey.has(key)) continue;

      const isFrontier = isOutlier || dist > 0.56;
      const initialVis = isFrontier && hash2d(c, r, layoutSeed) < 0.2 ? 0.18 : 1;

      const cell: GridCell = {
        col: c,
        row: r,
        corner: 'tl',
        diagDist: c + r,
        baseAlpha: Math.max(0.16, 0.31 - dist * 0.13),
        hoverGlow: 0,
        waveEnergy: 0,
        waveFill: 0,
        isFrontier,
        visibility: initialVis,
        targetVisibility: initialVis,
      };
      cells.push(cell);
      byKey.set(key, cell);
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
      if (byKey.has(key)) continue;

      const isFrontier = isOutlier || dist > 0.54;
      const initialVis = isFrontier && hash2d(dc, dr, layoutSeed + 7) < 0.2 ? 0.18 : 1;

      const cell: GridCell = {
        col: c,
        row: r,
        corner: 'br',
        diagDist: dc + dr,
        baseAlpha: Math.max(0.16, 0.31 - dist * 0.13),
        hoverGlow: 0,
        waveEnergy: 0,
        waveFill: 0,
        isFrontier,
        visibility: initialVis,
        targetVisibility: initialVis,
      };
      cells.push(cell);
      byKey.set(key, cell);
    }
  }

  return { cells, byKey };
}

/**
 * Grade arquitetonica monocromatica nos cantos (referencia Render login):
 * - Cada quadrado individual acende ao passar/repousar o cursor sobre ele e esmaece suavemente ao sair.
 * - Tambem reage em cascata diagonal ao passar o mouse e clicar nos menus e cenas.
 * - Zero spotlight radial, 0% CPU quando em repouso e respeito integral a prefers-reduced-motion.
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
    let cellsByKey = new Map<string, GridCell>();
    let waves: WavePulse[] = [];
    let activeCellKey: string | null = null;
    let rafId = 0;
    let lastFrameTs = 0;
    let lastHoveredMenu: Element | null = null;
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
      const built = buildCornerCells(cols, rows, layoutSeed);
      cells = built.cells;
      cellsByKey = built.byKey;
      render(performance.now(), 0);
    };

    const render = (now: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);

      const activeWaves: WavePulse[] = [];
      for (const w of waves) {
        if (now - w.startTime <= w.durationMs) {
          activeWaves.push(w);
        }
      }
      waves = activeWaves;

      let hasMotion = waves.length > 0;

      for (const cell of cells) {
        const key = `${cell.col}:${cell.row}`;

        // 1. Reacao individual por celula (video Render: acende imediatamente, segura sob o cursor e esmaece ao sair)
        const isUnderCursor = key === activeCellKey;
        if (isUnderCursor) {
          if (prefersReducedMotion) {
            cell.hoverGlow = 1;
          } else {
            cell.hoverGlow += (1 - cell.hoverGlow) * Math.min(1, dtSec * 26 || 1);
            if (cell.hoverGlow < 0.995) hasMotion = true;
            else cell.hoverGlow = 1;
          }
        } else if (cell.hoverGlow > 0) {
          if (prefersReducedMotion) {
            cell.hoverGlow = 0;
          } else {
            // Rastro suave (~700ms) ao mover o cursor pelos quadrados
            cell.hoverGlow *= Math.pow(0.08, dtSec);
            if (cell.hoverGlow < 0.005) cell.hoverGlow = 0;
            else hasMotion = true;
          }
        }

        // 2. Transicao suave das celulas da fronteira
        const visDiff = cell.targetVisibility - cell.visibility;
        if (Math.abs(visDiff) > 0.005) {
          cell.visibility += visDiff * Math.min(1, dtSec * 8 || 1);
          hasMotion = true;
        } else {
          cell.visibility = cell.targetVisibility;
        }

        // 3. Onda diagonal de menus (hover e clique)
        let targetEnergy = 0;
        let targetFill = 0;

        for (const w of waves) {
          if (w.originCorner !== 'both' && w.originCorner !== cell.corner) continue;
          const progress = Math.min(1, Math.max(0, (now - w.startTime) / w.durationMs));
          const eased = 1 - Math.pow(1 - progress, 3);
          const waveFront = eased * w.maxDist;
          const bandWidth = w.kind === 'click' ? 3.2 : 2.5;
          const delta = Math.abs(cell.diagDist - waveFront);

          if (delta < bandWidth) {
            const bandFactor = 1 - delta / bandWidth;
            const fadeOut = 1 - progress * 0.72;
            const sparkle = 0.68 + 0.32 * hash2d(cell.col, cell.row, w.seedOffset);
            const intensity = bandFactor * fadeOut * sparkle;

            if (w.kind === 'click') {
              targetEnergy = Math.max(targetEnergy, intensity * 0.72);
              targetFill = Math.max(targetFill, intensity * 0.14);
            } else {
              targetEnergy = Math.max(targetEnergy, intensity * 0.36);
              targetFill = Math.max(targetFill, intensity * 0.06);
            }
          }
        }

        if (targetEnergy > cell.waveEnergy) {
          cell.waveEnergy += (targetEnergy - cell.waveEnergy) * Math.min(1, dtSec * 18 || 1);
        } else if (cell.waveEnergy > 0) {
          cell.waveEnergy *= Math.pow(0.06, dtSec);
          if (cell.waveEnergy < 0.004) cell.waveEnergy = 0;
        }

        if (targetFill > cell.waveFill) {
          cell.waveFill += (targetFill - cell.waveFill) * Math.min(1, dtSec * 16 || 1);
        } else if (cell.waveFill > 0) {
          cell.waveFill *= Math.pow(0.05, dtSec);
          if (cell.waveFill < 0.002) cell.waveFill = 0;
        }

        if (cell.waveEnergy > 0 || cell.waveFill > 0) {
          hasMotion = true;
        }

        const x = cell.col * CELL_SIZE + 0.5;
        const y = cell.row * CELL_SIZE + 0.5;
        const size = CELL_SIZE;

        // Combina estado base + hover individual do quadrado + onda de menu
        const hoverStrokeBoost = cell.hoverGlow * 0.42;
        const hoverFillBoost = cell.hoverGlow * 0.16;

        const effectiveVis = Math.max(cell.visibility, cell.hoverGlow);
        const strokeAlpha = Math.min(
          0.9,
          (cell.baseAlpha + cell.waveEnergy + hoverStrokeBoost) * effectiveVis
        );
        const fillAlpha = Math.min(
          0.22,
          (cell.waveFill + hoverFillBoost) * effectiveVis
        );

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

    const triggerMenuWave = (kind: 'hover' | 'click', target: Element) => {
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
              cell.visibility = h < 0.24 ? 0.16 : 1;
              cell.targetVisibility = cell.visibility;
            }
          }
          render(performance.now(), 0);
        }
        return;
      }

      if (kind === 'click') {
        layoutSeed += 1;
        for (const cell of cells) {
          if (cell.isFrontier) {
            const h = hash2d(cell.col, cell.row, layoutSeed);
            cell.targetVisibility = h < 0.24 ? 0.14 : 1;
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

      if (waves.length > 4) {
        waves.shift();
      }
      ensureAnimating();
    };

    // Hover direto sobre cada quadrado da grade (exatamente como no video Render)
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const col = Math.floor(e.clientX / CELL_SIZE);
      const row = Math.floor(e.clientY / CELL_SIZE);
      const key = `${col}:${row}`;
      const nextKey = cellsByKey.has(key) ? key : null;

      if (nextKey !== activeCellKey) {
        activeCellKey = nextKey;
        if (prefersReducedMotion) {
          render(performance.now(), 0);
        } else {
          ensureAnimating();
        }
      }
    };

    const handlePointerLeaveWindow = () => {
      if (activeCellKey !== null) {
        activeCellKey = null;
        if (prefersReducedMotion) {
          render(performance.now(), 0);
        } else {
          ensureAnimating();
        }
      }
    };

    const handlePointerOverMenu = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = (e.target as Element | null)?.closest(MENU_SELECTOR);
      if (!target || target === lastHoveredMenu) return;
      lastHoveredMenu = target;

      const now = performance.now();
      if (now - lastHoverEmitAt < 90) return;
      lastHoverEmitAt = now;
      triggerMenuWave('hover', target);
    };

    const handlePointerOutMenu = (e: PointerEvent) => {
      if (!lastHoveredMenu) return;
      const related = e.relatedTarget as Element | null;
      if (!related || !lastHoveredMenu.contains(related)) {
        lastHoveredMenu = null;
      }
    };

    const handleClickMenu = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest(MENU_SELECTOR);
      if (!target) return;
      triggerMenuWave('click', target);
    };

    rebuildGrid();

    window.addEventListener('resize', rebuildGrid, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeaveWindow, { passive: true });
    document.addEventListener('pointerover', handlePointerOverMenu, { passive: true });
    document.addEventListener('pointerout', handlePointerOutMenu, { passive: true });
    document.addEventListener('click', handleClickMenu, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', rebuildGrid);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeaveWindow);
      document.removeEventListener('pointerover', handlePointerOverMenu);
      document.removeEventListener('pointerout', handlePointerOutMenu);
      document.removeEventListener('click', handleClickMenu);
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

import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Crown, User, Users } from 'lucide-react';
import type { RoomListener } from '../types';
import { stripEmoji } from '../utils/icons';
import { uiSounds } from '../utils/uiSounds';

interface ConnectedListenersPopoverProps {
  listenerCount: number;
  listeners: RoomListener[];
  hostOnline: boolean;
  isHost: boolean;
}

export const ConnectedListenersPopover: React.FC<ConnectedListenersPopoverProps> = ({
  listenerCount,
  listeners,
  hostOnline,
  isHost,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverId = useId();
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const displayedCount = Math.max(listenerCount, listeners.length);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          uiSounds.tap();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={popoverId}
        className={`ui-transition inline-flex items-center gap-1.5 rounded-sharp border px-2.5 py-1.5 text-xs text-ink-primary whitespace-nowrap shrink-0 tabular-nums ${
          open
            ? 'border-border-strong bg-bg-surface-2'
            : 'border-border-default bg-bg-surface hover:border-border-strong hover:bg-bg-surface-2'
        }`}
        title={`${displayedCount} ${
          displayedCount === 1 ? 'ouvinte conectado' : 'ouvintes conectados'
        } nesta sala em tempo real (clique para ver quem está na sala)`}
      >
        <Users className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="font-semibold">{displayedCount}</span>
        <span className="hidden 2xl:inline text-ink-muted">
          {displayedCount === 1 ? 'ouvinte' : 'ouvintes'}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={popoverId}
            role="dialog"
            aria-label="Participantes conectados na sala"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="absolute right-0 top-full mt-2 z-50 w-72 rounded-sharp border border-border-strong bg-bg-surface text-ink-primary overflow-hidden shadow-2xl"
          >
            {/* Cabecalho */}
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border-default bg-bg-base">
              <span className="font-display text-sm uppercase tracking-wide text-ink-primary">
                Na sala agora
              </span>
              <span className="text-xs tabular-nums text-ink-dim">
                {displayedCount} {displayedCount === 1 ? 'ouvinte' : 'ouvintes'}
              </span>
            </div>

            {/* Status do Mestre */}
            <div className="px-3.5 py-2.5 border-b border-border-default flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Crown
                  className="w-3.5 h-3.5 text-ink-primary shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="font-medium text-ink-primary truncate">
                  Mestre da mesa
                </span>
                {isHost && (
                  <span className="rounded-sharp border border-border-strong bg-bg-surface-2 px-1.5 py-0.5 text-[10px] uppercase text-ink-muted shrink-0">
                    Você
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1.5 text-ink-muted shrink-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    hostOnline ? 'bg-ink-primary' : 'border border-ink-dim bg-transparent'
                  }`}
                  aria-hidden="true"
                />
                <span>{hostOnline ? 'Online' : 'Offline'}</span>
              </span>
            </div>

            {/* Lista de ouvintes */}
            {listeners.length > 0 ? (
              <ul className="divide-y divide-border-default max-h-60 overflow-y-auto">
                {listeners.map((listener) => {
                  const safeName = stripEmoji(listener.name);
                  return (
                    <li
                      key={listener.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <User
                          className="w-3.5 h-3.5 text-ink-muted shrink-0"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span
                          className={
                            safeName
                              ? 'text-ink-primary font-medium truncate'
                              : 'text-ink-muted truncate'
                          }
                        >
                          {safeName || 'Ouvinte sem nome'}
                        </span>
                      </div>
                      <span className="text-ink-dim shrink-0">Ouvindo</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-3.5 py-4 text-xs text-ink-muted">
                {displayedCount > 0
                  ? `${displayedCount} ${
                      displayedCount === 1 ? 'ouvinte conectado' : 'ouvintes conectados'
                    } sem nome informado.`
                  : 'Nenhum ouvinte conectado ainda. Compartilhe o código da sala para convidar a mesa.'}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

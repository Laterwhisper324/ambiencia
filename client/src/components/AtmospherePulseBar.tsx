import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Flame, Hand, Sparkles, Zap, type LucideIcon } from 'lucide-react';
import type { PulseKind, RoomPulseEvent } from '../types';
import { stripEmoji } from '../utils/icons';
import { uiSounds } from '../utils/uiSounds';

interface PulseOption {
  kind: PulseKind;
  label: string;
  Icon: LucideIcon;
}

export const PULSE_OPTIONS: PulseOption[] = [
  { kind: 'epico', label: 'Épico', Icon: Flame },
  { kind: 'tenso', label: 'Tenso', Icon: Zap },
  { kind: 'imerso', label: 'Imerso', Icon: Sparkles },
  { kind: 'aplausos', label: 'Aplausos', Icon: Hand },
];

export function getPulseMeta(kind: PulseKind): PulseOption {
  return PULSE_OPTIONS.find((p) => p.kind === kind) || PULSE_OPTIONS[0];
}

interface AtmospherePulseBarProps {
  recentPulses: RoomPulseEvent[];
  onSendPulse: (kind: PulseKind) => void;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Pulso da Mesa (inspirado em Bencho): permite que ouvintes e mestre compartilhem
 * reacoes tateis monocromaticas em tempo real sem chat invasivo nem emojis.
 */
export const AtmospherePulseBar: React.FC<AtmospherePulseBarProps> = ({
  recentPulses,
  onSendPulse,
  disabled = false,
  compact = false,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [cooldown, setCooldown] = useState(false);

  const handleClick = (kind: PulseKind) => {
    if (disabled || cooldown) return;
    uiSounds.pulse();
    onSendPulse(kind);
    setCooldown(true);
    window.setTimeout(() => setCooldown(false), 1500);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-ink-muted">
          Pulso da mesa (reação silenciosa para a sala)
        </span>

        <div className="flex items-center gap-1.5 flex-wrap">
          {PULSE_OPTIONS.map(({ kind, label, Icon }) => (
            <button
              key={kind}
              type="button"
              disabled={disabled || cooldown}
              onClick={() => handleClick(kind)}
              className={`btn-outline ${
                compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'
              }`}
              title={`Enviar reação "${label}" para a sala`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Feed efemero de pulsos recebidos */}
      <div className="min-h-[28px] flex items-center gap-2 flex-wrap" aria-live="polite">
        <AnimatePresence mode="popLayout">
          {recentPulses.slice(-5).map((pulse) => {
            const { label, Icon } = getPulseMeta(pulse.kind);
            const safeSender = stripEmoji(pulse.senderName);
            return (
              <motion.span
                key={pulse.id}
                layout={!shouldReduceMotion}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.92, y: 6 }
                }
                animate={
                  shouldReduceMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1, y: 0 }
                }
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.94, y: -4 }
                }
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="inline-flex items-center gap-1.5 rounded-sharp border border-border-strong bg-bg-surface-2 px-2.5 py-1 text-xs text-ink-primary"
              >
                <Icon className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <span>{safeSender ? `${safeSender} · ${label}` : label}</span>
              </motion.span>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
};

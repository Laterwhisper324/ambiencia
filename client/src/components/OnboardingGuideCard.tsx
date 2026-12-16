import React, { useState } from 'react';
import { Activity, Command, Share2, Sparkles, X } from 'lucide-react';
import { uiSounds } from '../utils/uiSounds';

const DISMISSED_KEY = 'ambiencia_onboarding_v2_dismissed';

interface OnboardingGuideCardProps {
  roomCode: string;
  onCopyShareLink: () => void;
  onOpenCommandPalette: () => void;
  onOpenTelemetry: () => void;
}

export const OnboardingGuideCard: React.FC<OnboardingGuideCardProps> = ({
  roomCode,
  onCopyShareLink,
  onOpenCommandPalette,
  onOpenTelemetry,
}) => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const handleDismiss = () => {
    uiSounds.tap();
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <section
      aria-label="Guia rápido da mesa"
      className="rounded-sharp border border-border-default bg-bg-surface p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-ink-primary">
            Comece em três passos rápidos
          </h2>
          <p className="text-xs text-ink-muted">
            Tudo está pronto para conduzir a sessão ao vivo sem tirar a atenção da mesa.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Ocultar guia rápido"
          className="ui-transition rounded-sharp p-1 text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
          title="Ocultar guia"
        >
          <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
            <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>1. Dispare cenas no teclado</span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Use as teclas 1 a 9 para alternar cenas e Espaço para pausar ou retomar sem sair da narração.
          </p>
          <button
            type="button"
            onClick={() => {
              uiSounds.tap();
              onOpenCommandPalette();
            }}
            className="btn-link text-xs whitespace-nowrap"
          >
            <Command className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
            <span>Abrir busca rápida (Ctrl+K)</span>
          </button>
        </div>

        <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
            <Share2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>2. Convide os participantes</span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Os jogadores entram direto pelo link /sala/{roomCode} sem criar conta e ouvem em sincronia.
          </p>
          <button
            type="button"
            onClick={() => {
              uiSounds.success();
              onCopyShareLink();
            }}
            className="btn-link text-xs whitespace-nowrap"
          >
            <Share2 className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
            <span>Copiar link da sala agora</span>
          </button>
        </div>

        <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
            <Activity className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>3. Monitore a estabilidade</span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Acompanhe latência, estabilidade da sala e reconexão automática pelo painel de telemetria.
          </p>
          <button
            type="button"
            onClick={() => {
              uiSounds.tap();
              onOpenTelemetry();
            }}
            className="btn-link text-xs whitespace-nowrap"
          >
            <Activity className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
            <span>Abrir painel de telemetria</span>
          </button>
        </div>
      </div>
    </section>
  );
};

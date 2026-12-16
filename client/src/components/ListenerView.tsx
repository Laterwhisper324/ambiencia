import React from 'react';
import { AlertTriangle, CloudRain, Radio, Users, Volume2, VolumeX } from 'lucide-react';
import type { ActiveSceneSummary, RoomPlaybackState } from '../types';

interface Props {
  roomCode: string;
  roomState: RoomPlaybackState | null;
  roomNotFoundError: string | null;
  activeScene: ActiveSceneSummary | null;
  hostOnline: boolean;
  listenerCount: number;
  listenerUnlocked: boolean;
  autoplayBlocked: boolean;
  localVolume: number;
  localMuted: boolean;
  oneWayLatencySec: number;
  joinCodeInput: string;
  onJoinCodeInputChange: (val: string) => void;
  onSwitchRoom: (code: string) => void;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
}

export const ListenerView: React.FC<Props> = ({
  roomCode,
  roomState,
  roomNotFoundError,
  activeScene,
  hostOnline,
  listenerCount,
  listenerUnlocked,
  autoplayBlocked,
  localVolume,
  localMuted,
  oneWayLatencySec,
  joinCodeInput,
  onJoinCodeInputChange,
  onSwitchRoom,
  onUnlockAudio,
  onToggleMute,
  onVolumeChange,
}) => {
  const sceneAccentColor = activeScene?.color || '#cc001e';

  return (
    <div className="max-w-2xl mx-auto py-8 space-y-6">
      {/* Top Room Switcher & Live Presence Strip */}
      <div className="rounded-xl border border-border-default bg-bg-surface p-5 flex items-center justify-between gap-4 shadow-card-elevated">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                hostOnline
                  ? 'border-status-ok/35 bg-status-ok/10 text-emerald-300'
                  : 'border-border-default bg-bg-elevated text-ink-secondary'
              }`}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              {hostOnline ? 'Anfitrião online' : 'Anfitrião ausente'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-mono tabular-nums border border-border-default bg-bg-base text-ink-secondary">
              <Users className="w-3 h-3 text-accent-text" aria-hidden="true" />
              {listenerCount} {listenerCount === 1 ? 'ouvinte' : 'ouvintes'}
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold text-ink-primary tracking-tight truncate">
            {roomState?.name || `Sala ${roomCode}`}
          </h1>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (joinCodeInput.trim()) {
              onSwitchRoom(joinCodeInput.trim().toUpperCase());
            }
          }}
          className="flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            aria-label="Código da sala"
            value={joinCodeInput}
            onChange={(e) => onJoinCodeInputChange(e.target.value.toUpperCase())}
            placeholder="Código"
            maxLength={10}
            className="w-28 rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs font-mono uppercase text-ink-primary placeholder-ink-muted focus:border-accent"
          />
          <button
            type="submit"
            className="taste-btn rounded-lg bg-bg-hover hover:bg-accent hover:text-white px-3.5 py-2 text-xs font-semibold text-ink-primary"
          >
            Trocar sala
          </button>
        </form>
      </div>

      {/* Atmospheric Main Stage */}
      <section
        aria-label="Reprodução sincronizada da sala"
        className="relative rounded-2xl border border-border-default bg-bg-surface p-8 shadow-card-elevated overflow-hidden space-y-7"
      >
        <div
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-56 rounded-full blur-3xl opacity-20"
          style={{
            background: `radial-gradient(circle, ${sceneAccentColor} 0%, transparent 72%)`,
          }}
          aria-hidden="true"
        />

        {roomNotFoundError ? (
          <div className="relative z-10 text-center space-y-5 py-4">
            <div className="w-12 h-12 rounded-xl bg-accent/15 border border-accent/35 text-accent-text flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                Sala não encontrada
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed">{roomNotFoundError}</p>
            </div>
            <button
              type="button"
              onClick={() => onSwitchRoom('AB12CD')}
              className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-6 py-2.5 text-xs shadow-brand-glow-sm"
            >
              Voltar para a sala principal (AB12CD)
            </button>
          </div>
        ) : !listenerUnlocked ? (
          <div className="relative z-10 text-center space-y-6 py-4">
            {activeScene && (
              <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold border border-border-strong bg-bg-base/80 text-ink-primary">
                <span aria-hidden="true">{activeScene.emoji}</span>
                <span>Cena em andamento: {activeScene.name}</span>
              </div>
            )}

            <div className="space-y-2.5 max-w-md mx-auto">
              <h2 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
                {autoplayBlocked
                  ? 'Clique para ativar o som'
                  : 'Pronto para entrar na sessão?'}
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                {autoplayBlocked
                  ? 'O navegador pausou o áudio automático desta aba. Clique abaixo para retomar a trilha sincronizada com o mestre.'
                  : 'Libere o áudio do navegador para escutar as trilhas, cenas e camadas de ambiente em sincronia ao vivo com a mesa.'}
              </p>
              {roomState?.currentTrack && (
                <p className="text-xs text-ink-muted pt-1">
                  Na mesa agora:{' '}
                  <strong className="text-ink-primary">{roomState.currentTrack.title}</strong>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onUnlockAudio}
              className="taste-btn inline-flex items-center gap-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold px-8 py-3.5 text-sm shadow-brand-glow"
            >
              <Volume2 className="w-4 h-4" aria-hidden="true" />
              <span>{autoplayBlocked ? 'Clique para ativar o som' : 'Entrar e ouvir'}</span>
            </button>
          </div>
        ) : (
          <div className="relative z-10 space-y-6">
            <div className="flex items-center justify-between gap-4">
              {activeScene ? (
                <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold border border-accent/40 bg-accent/15 text-ink-primary">
                  <span aria-hidden="true">{activeScene.emoji}</span>
                  <span>Cena ativa: {activeScene.name}</span>
                </div>
              ) : (
                <span className="text-xs text-ink-secondary">Sem cena selecionada</span>
              )}

              <span className="text-xs font-mono text-ink-secondary">
                {roomState?.isPlaying ? 'Tocando agora' : 'Em pausa'}
              </span>
            </div>

            <div className="space-y-2.5">
              <h2 className="font-display text-3xl font-bold tracking-tight text-ink-primary leading-tight break-words">
                {roomState?.currentTrack?.title ||
                  'Aguardando o anfitrião disparar uma cena...'}
              </h2>

              {roomState?.ambientIsPlaying && roomState?.ambientTrack && (
                <div className="inline-flex items-center gap-2 text-xs text-accent-text font-medium">
                  <CloudRain className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Camada ambiente: {roomState.ambientTrack.title}</span>
                </div>
              )}
            </div>

            {/* Single Unified Listener Volume Control */}
            <div className="rounded-xl border border-border-subtle bg-bg-base p-5 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <label htmlFor="listener-volume-slider" className="text-ink-primary">
                  Seu volume de ouvinte
                </label>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {localMuted ? 'Mudo' : `${Math.round(localVolume * 100)}%`}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={localMuted}
                  aria-label={localMuted ? 'Ativar som' : 'Silenciar som'}
                  className={`taste-btn p-2.5 rounded-lg border ${
                    localMuted
                      ? 'border-accent bg-accent text-white'
                      : 'border-border-default bg-bg-surface text-ink-primary hover:bg-bg-hover'
                  }`}
                  title={localMuted ? 'Desmutar' : 'Silenciar'}
                >
                  {localMuted ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <input
                  id="listener-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={localMuted ? 0 : localVolume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="flex-1 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted pt-1 border-t border-border-subtle">
              <span>Latência estimada: {Math.round(oneWayLatencySec * 1000)} ms</span>
              <span>Sincronização automática ativa</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CloudRain,
  Headphones,
  Radio,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { ActiveSceneSummary, RoomPlaybackState } from '../types';
import { SceneIcon, stripEmoji } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';

interface ListenerViewProps {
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
  onVolumeChange: (vol: number) => void;
}

export const ListenerView: React.FC<ListenerViewProps> = ({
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
  const effectiveVolumePct = localMuted ? 0 : Math.round(localVolume * 100);
  const safeRoomName = stripEmoji(roomState?.name) || 'Sala sincronizada';
  const safeSceneName = stripEmoji(activeScene?.name) || 'Aguardando cena';
  const safeTrackTitle =
    stripEmoji(roomState?.currentTrack?.title) || 'Nenhuma faixa em reprodução no momento';
  const safeAmbientTitle = stripEmoji(roomState?.ambientTrack?.title);

  if (roomNotFoundError) {
    return (
      <div className="max-w-xl mx-auto py-16">
        <div className="rounded-sharp border border-dashed border-border-strong bg-bg-surface p-8 space-y-6">
          <div className="w-12 h-12 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center text-ink-primary">
            <AlertTriangle className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl uppercase tracking-wide text-ink-primary">
              Sala {roomCode} não encontrada
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              {stripEmoji(roomNotFoundError)}
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = joinCodeInput.trim().toUpperCase();
              if (cleaned) onSwitchRoom(cleaned);
            }}
            className="divider-dotted pt-5 flex items-center gap-2"
          >
            <label htmlFor="listener-retry-code" className="sr-only">
              Código de outra sala
            </label>
            <input
              id="listener-retry-code"
              type="text"
              value={joinCodeInput}
              onChange={(e) => onJoinCodeInputChange(e.target.value.toUpperCase())}
              placeholder="Ex.: AB12CD"
              maxLength={12}
              className="flex-1 rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary placeholder-ink-dim uppercase focus:border-border-strong"
            />
            <button
              type="submit"
              className="btn-primary px-5 py-2.5 text-xs uppercase"
            >
              <span>Acessar sala</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-8 space-y-8">
      {/* Cabecalho editorial minimalista da sala */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-4xl xl:text-5xl uppercase tracking-wide text-ink-primary leading-none">
              {safeSceneName}
            </h1>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Radio className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
              <span>Sala {roomCode}</span>
              <span aria-hidden="true">/</span>
              <span>{safeRoomName}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-sharp border border-border-default bg-bg-surface px-3 py-1.5 text-xs text-ink-primary">
              <span
                className={`w-2 h-2 rounded-full ${
                  hostOnline ? 'bg-ink-primary' : 'border border-ink-dim bg-transparent'
                }`}
                aria-hidden="true"
              />
              <span>{hostOnline ? 'Mestre online' : 'Mestre offline'}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-sharp border border-border-default bg-bg-surface px-3 py-1.5 text-xs text-ink-primary tabular-nums">
              <Users className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
              <span className="font-semibold">{listenerCount}</span>
              <span className="text-ink-muted">
                {listenerCount === 1 ? 'ouvinte' : 'ouvintes'}
              </span>
            </div>
          </div>
        </div>

        {/* Cartao principal de audicao sincronizada */}
        <div className="rounded-sharp border border-border-default bg-bg-surface">
          {/* Bloco da cena + faixa */}
          <div className="p-6 xl:p-8 flex items-start gap-6">
            <div
              className={`w-16 h-16 rounded-sharp border flex items-center justify-center shrink-0 ${
                roomState?.isPlaying
                  ? 'bg-accent text-accent-ink border-accent'
                  : 'bg-bg-base text-ink-primary border-border-default'
              }`}
            >
              <SceneIcon value={activeScene?.emoji} className="w-7 h-7" strokeWidth={1.5} />
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <h2 className="text-xl font-semibold text-ink-primary leading-snug break-words">
                {safeTrackTitle}
              </h2>

              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-2 text-ink-primary font-medium">
                  <EqualizerBars active={Boolean(roomState?.isPlaying && listenerUnlocked)} />
                  <span>
                    {roomState?.isPlaying ? 'Tocando agora' : 'Reprodução pausada'}
                  </span>
                </span>
                {roomState?.currentTrack && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span>
                      {roomState.currentTrack.sourceType === 'youtube'
                        ? 'Fonte: YouTube'
                        : 'Fonte: Áudio direto'}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CloudRain className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                  {roomState?.ambientTrack ? (
                    <span>
                      Ambiente:{' '}
                      <strong className="font-medium text-ink-primary">
                        {safeAmbientTitle}
                      </strong>
                      {roomState.ambientIsPlaying ? ' (em loop)' : ' (pausado)'}
                    </span>
                  ) : (
                    <span>Sem camada ambiente ativa</span>
                  )}
                </span>

                {oneWayLatencySec > 0 && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums text-ink-dim">
                    <Wifi className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Sincronia ~{Math.round(oneWayLatencySec * 1000)} ms</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Acao de desbloqueio de audio OU controle unico de volume */}
          <div className="divider-dotted px-6 xl:px-8 py-6">
            {!listenerUnlocked ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink-primary">
                    {autoplayBlocked
                      ? 'O navegador pausou a reprodução automática.'
                      : 'Pronto para ouvir a mesa sincronizada.'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {autoplayBlocked
                      ? 'Clique no botão ao lado para autorizar o áudio neste dispositivo.'
                      : 'Ao entrar, o áudio acompanha o mestre automaticamente no ponto exato da trilha.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onUnlockAudio}
                  className="btn-primary px-6 py-3 text-xs uppercase shrink-0"
                >
                  <Headphones className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>
                    {autoplayBlocked ? 'Clique para ativar o som' : 'Entrar e ouvir'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <Headphones className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                    <label htmlFor="listener-local-volume">Volume neste dispositivo</label>
                  </div>
                  <span className="text-xs font-medium tabular-nums text-ink-primary">
                    {effectiveVolumePct}%
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={localMuted ? 'Reativar som local' : 'Silenciar som local'}
                    aria-pressed={localMuted}
                    className="btn-outline w-9 h-9 p-0 shrink-0"
                  >
                    {localMuted || localVolume === 0 ? (
                      <VolumeX className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>
                  <input
                    id="listener-local-volume"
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
            )}
          </div>
        </div>
      </section>

      {/* Trocar de sala por codigo */}
      <section className="divider-dotted pt-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = joinCodeInput.trim().toUpperCase();
            if (cleaned) onSwitchRoom(cleaned);
          }}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <label
            htmlFor="listener-room-code-input"
            className="text-xs text-ink-muted"
          >
            Entrar em outra sala por código
          </label>
          <div className="flex items-center gap-2">
            <input
              id="listener-room-code-input"
              type="text"
              value={joinCodeInput}
              onChange={(e) => onJoinCodeInputChange(e.target.value.toUpperCase())}
              placeholder="AB12CD"
              maxLength={12}
              className="w-32 rounded-sharp border border-border-default bg-bg-surface px-3 py-2 text-xs text-ink-primary placeholder-ink-dim uppercase focus:border-border-strong"
            />
            <button
              type="submit"
              className="btn-outline px-4 py-2 text-xs uppercase"
            >
              <span>Entrar</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

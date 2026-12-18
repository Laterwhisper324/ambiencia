import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CloudRain,
  Headphones,
  Music,
  Pencil,
  Radio,
  RefreshCw,
  RotateCcw,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ActiveSceneSummary,
  ConnectionStatus,
  ConnectionTelemetry,
  PulseKind,
  RoomPlaybackState,
  RoomPulseEvent,
} from '../types';
import { SceneIcon, stripEmoji, stripEmojiInput } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';
import { AmbientWaveCanvas } from './AmbientWaveCanvas';
import { AtmospherePulseBar } from './AtmospherePulseBar';
import { SceneRevealHeading } from './SceneRevealHeading';
import { uiSounds } from '../utils/uiSounds';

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
  localAmbientVolume?: number;
  onAmbientVolumeChange?: (vol: number) => void;
  onResetVolumes?: () => void;
  listenerName?: string;
  onListenerNameChange?: (name: string) => void;
  connStatus: ConnectionStatus;
  telemetry: ConnectionTelemetry;
  recentPulses: RoomPulseEvent[];
  onSendPulse: (kind: PulseKind) => void;
  onOpenTelemetry: () => void;
  onForceResync: () => void;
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
  localAmbientVolume = 1,
  onAmbientVolumeChange,
  onResetVolumes,
  listenerName = '',
  onListenerNameChange,
  connStatus,
  telemetry,
  recentPulses,
  onSendPulse,
  onOpenTelemetry,
  onForceResync,
  joinCodeInput,
  onJoinCodeInputChange,
  onSwitchRoom,
  onUnlockAudio,
  onToggleMute,
  onVolumeChange,
}) => {
  const [entryName, setEntryName] = useState<string>(() => stripEmojiInput(listenerName).slice(0, 32));
  const [editingName, setEditingName] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>(() => stripEmojiInput(listenerName).slice(0, 32));
  const lastNonZeroAmbientRef = useRef<number>(localAmbientVolume > 0 ? localAmbientVolume : 1);

  useEffect(() => {
    const cleaned = stripEmojiInput(listenerName).slice(0, 32);
    setEntryName(cleaned);
    if (!editingName) {
      setNameDraft(cleaned);
    }
  }, [listenerName, editingName]);

  useEffect(() => {
    if (localAmbientVolume > 0) {
      lastNonZeroAmbientRef.current = localAmbientVolume;
    }
  }, [localAmbientVolume]);

  const effectiveMusicPct = localMuted ? 0 : Math.round(localVolume * 100);
  const effectiveAmbientPct = localMuted ? 0 : Math.round(localAmbientVolume * 100);
  const isAmbientMuted = localMuted || localAmbientVolume <= 0.005;
  const hasCustomBalance =
    localMuted ||
    Math.abs(localVolume - 1) > 0.005 ||
    Math.abs(localAmbientVolume - 1) > 0.005;

  const safeRoomName = stripEmoji(roomState?.name) || 'Sala sincronizada';
  const safeSceneName = stripEmoji(activeScene?.name) || 'Aguardando cena';
  const safeTrackTitle =
    stripEmoji(roomState?.currentTrack?.title) || 'Nenhuma faixa em reprodução no momento';
  const safeAmbientTitle = stripEmoji(roomState?.ambientTrack?.title);
  const safeListenerName = stripEmoji(listenerName).slice(0, 32);

  const handleToggleAmbientMute = () => {
    uiSounds.tap();
    if (localMuted) {
      onToggleMute();
      const restore = lastNonZeroAmbientRef.current > 0 ? lastNonZeroAmbientRef.current : 1;
      onAmbientVolumeChange?.(restore);
      return;
    }
    if (localAmbientVolume > 0.005) {
      lastNonZeroAmbientRef.current = localAmbientVolume;
      onAmbientVolumeChange?.(0);
    } else {
      const restore = lastNonZeroAmbientRef.current > 0 ? lastNonZeroAmbientRef.current : 1;
      onAmbientVolumeChange?.(restore);
    }
  };

  const handleResetAllVolumes = () => {
    uiSounds.tap();
    if (onResetVolumes) {
      onResetVolumes();
      return;
    }
    if (localMuted) onToggleMute();
    onVolumeChange(1);
    onAmbientVolumeChange?.(1);
  };

  const handleCommitInlineName = () => {
    const cleaned = stripEmoji(nameDraft).slice(0, 32);
    onListenerNameChange?.(cleaned);
    setNameDraft(cleaned);
    setEditingName(false);
    uiSounds.tap();
  };

  const handleCancelInlineName = () => {
    setNameDraft(stripEmojiInput(listenerName).slice(0, 32));
    setEditingName(false);
  };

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
            <SceneRevealHeading
              text={safeSceneName}
              className="font-display text-4xl xl:text-5xl uppercase tracking-wide text-ink-primary leading-none"
            />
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
        <div className="rounded-sharp border border-border-default bg-bg-surface overflow-hidden">
          {/* Bloco da cena + faixa */}
          <div className="p-6 xl:p-8 flex items-start gap-6">
            <div
              className={`w-16 h-16 rounded-sharp border flex items-center justify-center shrink-0 ui-transition ${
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

                <button
                  type="button"
                  onClick={() => {
                    uiSounds.tap();
                    onOpenTelemetry();
                  }}
                  className="btn-link text-xs tabular-nums"
                  title="Abrir diagnóstico de conexão e gráfico de latência"
                >
                  <Activity className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>
                    Estabilidade {telemetry.stabilityScore}%
                    {telemetry.rttMs > 0 ? ` · ${telemetry.rttMs} ms` : ''}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Onda atmosferica monocromatica */}
          <div className="px-6 xl:px-8 pb-3">
            <AmbientWaveCanvas isPlaying={Boolean(roomState?.isPlaying && listenerUnlocked)} />
          </div>

          {/* Acao de desbloqueio de audio OU equilibrio independente (Musica + Ambiente) */}
          <div className="divider-dotted px-6 xl:px-8 py-6">
            {!listenerUnlocked ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = stripEmoji(entryName).slice(0, 32);
                  onListenerNameChange?.(cleaned);
                  uiSounds.success();
                  onUnlockAudio();
                }}
                className="space-y-4"
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink-primary">
                    {autoplayBlocked
                      ? 'O navegador pausou a reprodução automática.'
                      : 'Pronto para ouvir a mesa sincronizada.'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {autoplayBlocked
                      ? 'Clique abaixo para autorizar o áudio neste dispositivo.'
                      : 'Ao entrar, o áudio acompanha o mestre automaticamente no ponto exato da trilha.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <label
                      htmlFor="listener-entry-name"
                      className="block text-xs text-ink-muted"
                    >
                      Seu nome ou personagem (opcional)
                    </label>
                    <input
                      id="listener-entry-name"
                      type="text"
                      value={entryName}
                      onChange={(e) =>
                        setEntryName(stripEmojiInput(e.target.value).slice(0, 32))
                      }
                      maxLength={32}
                      placeholder="Ex.: Lyra, Bárbaro, Mesa 02"
                      className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-primary px-6 py-2.5 text-xs uppercase shrink-0 h-[42px]"
                  >
                    <Headphones className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    <span>
                      {autoplayBlocked ? 'Clique para ativar o som' : 'Entrar e ouvir'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>

                <p className="text-xs text-ink-dim">
                  Salvo apenas neste navegador, sem login.
                </p>
              </form>
            ) : (
              <div className="space-y-5">
                {/* Cabecalho do equilibrio + acoes rapidas */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-ink-primary font-medium">
                    <Headphones className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Equilíbrio neste dispositivo</span>
                  </div>

                  <div className="flex items-center gap-4">
                    {hasCustomBalance && (
                      <button
                        type="button"
                        onClick={handleResetAllVolumes}
                        className="btn-link text-xs"
                        title="Restaurar Música e Ambiente para 100%"
                      >
                        <RotateCcw className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                        <span>Restaurar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.tap();
                        onForceResync();
                      }}
                      className="btn-link text-xs"
                      title="Forçar sincronização imediata com o relógio da sala"
                    >
                      <RefreshCw className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>Ressincronizar</span>
                    </button>
                  </div>
                </div>

                {/* Dois sliders independentes: Musica e Ambiente */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Slider 1: Musica */}
                  <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <label
                          htmlFor="listener-local-volume"
                          className="flex items-center gap-1.5 text-xs font-medium text-ink-primary"
                        >
                          <Music className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
                          <span>Música</span>
                        </label>
                        <p className="text-xs text-ink-dim truncate mt-0.5">
                          {localMuted ? 'Som geral silenciado' : 'Trilha principal da sala'}
                        </p>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-ink-primary shrink-0">
                        {effectiveMusicPct}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          uiSounds.tap();
                          onToggleMute();
                        }}
                        aria-label={localMuted ? 'Reativar som geral' : 'Silenciar som geral'}
                        aria-pressed={localMuted}
                        title={localMuted ? 'Reativar som geral' : 'Silenciar som geral'}
                        className="btn-outline w-8 h-8 p-0 shrink-0"
                      >
                        {localMuted || localVolume === 0 ? (
                          <VolumeX className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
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

                  {/* Slider 2: Ambiente */}
                  <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <label
                          htmlFor="listener-ambient-volume"
                          className="flex items-center gap-1.5 text-xs font-medium text-ink-primary"
                        >
                          <CloudRain className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
                          <span>Ambiente</span>
                        </label>
                        <p className="text-xs text-ink-dim truncate mt-0.5">
                          {roomState?.ambientTrack && safeAmbientTitle
                            ? safeAmbientTitle
                            : 'Sem camada ativa (pré-ajuste)'}
                        </p>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-ink-primary shrink-0">
                        {effectiveAmbientPct}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleToggleAmbientMute}
                        aria-label={
                          isAmbientMuted
                            ? 'Reativar camada ambiente'
                            : 'Silenciar camada ambiente'
                        }
                        aria-pressed={isAmbientMuted}
                        title={
                          isAmbientMuted
                            ? 'Reativar camada ambiente'
                            : 'Silenciar camada ambiente'
                        }
                        className="btn-outline w-8 h-8 p-0 shrink-0"
                      >
                        {isAmbientMuted ? (
                          <VolumeX className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <CloudRain className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        )}
                      </button>
                      <input
                        id="listener-ambient-volume"
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={localMuted ? 0 : localAmbientVolume}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (localMuted) onToggleMute();
                          if (val > 0) lastNonZeroAmbientRef.current = val;
                          onAmbientVolumeChange?.(val);
                        }}
                        className="flex-1 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Chip compacto de identificacao do ouvinte com edicao inline */}
                <div className="divider-dotted pt-4 flex flex-wrap items-center justify-between gap-3">
                  {editingName ? (
                    <div className="flex items-center gap-2 w-full sm:w-auto flex-1">
                      <label htmlFor="listener-inline-name" className="sr-only">
                        Editar seu nome na mesa
                      </label>
                      <input
                        id="listener-inline-name"
                        type="text"
                        value={nameDraft}
                        onChange={(e) =>
                          setNameDraft(stripEmojiInput(e.target.value).slice(0, 32))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitInlineName();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            handleCancelInlineName();
                          }
                        }}
                        maxLength={32}
                        placeholder="Seu nome ou personagem"
                        autoFocus
                        className="flex-1 max-w-xs rounded-sharp border border-border-strong bg-bg-base px-3 py-1.5 text-xs text-ink-primary placeholder-ink-dim"
                      />
                      <button
                        type="button"
                        onClick={handleCommitInlineName}
                        aria-label="Salvar nome"
                        className="btn-primary px-2.5 py-1.5 text-xs"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Salvar</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelInlineName}
                        aria-label="Cancelar edição do nome"
                        className="btn-outline px-2 py-1.5 text-xs"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-sharp border border-border-default bg-bg-base px-3 py-1.5 text-xs">
                      <User className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      {safeListenerName ? (
                        <span className="text-ink-muted">
                          Na mesa como:{' '}
                          <strong className="font-medium text-ink-primary">
                            {safeListenerName}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-ink-muted">Entrou sem nome</span>
                      )}
                      {onListenerNameChange && (
                        <button
                          type="button"
                          onClick={() => {
                            uiSounds.tap();
                            setNameDraft(stripEmojiInput(listenerName).slice(0, 32));
                            setEditingName(true);
                          }}
                          className="btn-link text-xs ml-1"
                          title="Alterar como seu nome aparece na mesa"
                        >
                          <Pencil className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      )}
                    </div>
                  )}

                  <span className="text-xs text-ink-dim">
                    Ajustes salvos apenas neste navegador
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Pulso da Mesa: reacoes silenciosas dos participantes */}
          <div className="divider-dotted px-6 xl:px-8 py-4 bg-bg-base">
            <AtmospherePulseBar
              recentPulses={recentPulses}
              onSendPulse={onSendPulse}
              disabled={connStatus !== 'connected'}
              compact
            />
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

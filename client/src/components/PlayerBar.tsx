import React, { useEffect, useState } from 'react';
import {
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ActiveSceneSummary, RepeatMode, RoomPlaybackState } from '../types';
import type { YouTubePlayerHandle } from './YouTubeEmbedPlayer';
import { AnimatedPlayButton } from './AnimatedPlayButton';
import { SceneIcon, stripEmoji } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface PlayerBarProps {
  roomState: RoomPlaybackState | null;
  activeScene: ActiveSceneSummary | null;
  isHost: boolean;
  listenerUnlocked: boolean;
  showVolumeControl: boolean;
  localVolume: number;
  localMuted: boolean;
  onToggleMute: () => void;
  onLocalVolumeChange: (vol: number) => void;
  deckARef: React.RefObject<HTMLAudioElement>;
  deckBRef: React.RefObject<HTMLAudioElement>;
  activeDeckRef: React.MutableRefObject<'A' | 'B'>;
  ytPlayerRef: React.RefObject<YouTubePlayerHandle | null>;
  autoAdvanceLockRef: React.MutableRefObject<string | null>;
  getExpectedPositionSec: () => number;
  onHostCommand: (
    action:
      | 'play'
      | 'pause'
      | 'seek'
      | 'next'
      | 'prev'
      | 'set_shuffle'
      | 'set_repeat',
    extra?: Record<string, unknown>
  ) => void;
  onEnsureUnlocked: () => void;
  onReportPositionRef?: React.MutableRefObject<() => number>;
  ytDurationSec: number;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  roomState,
  activeScene,
  isHost,
  listenerUnlocked,
  showVolumeControl,
  localVolume,
  localMuted,
  onToggleMute,
  onLocalVolumeChange,
  deckARef,
  deckBRef,
  activeDeckRef,
  ytPlayerRef,
  autoAdvanceLockRef,
  getExpectedPositionSec,
  onHostCommand,
  onEnsureUnlocked,
  onReportPositionRef,
  ytDurationSec,
}) => {
  const [displayTimeSec, setDisplayTimeSec] = useState<number>(0);
  const [durationSec, setDurationSec] = useState<number>(0);

  useEffect(() => {
    if (onReportPositionRef) {
      onReportPositionRef.current = () => displayTimeSec;
    }
  }, [displayTimeSec, onReportPositionRef]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = roomState;
      if (!current?.currentTrack) {
        setDisplayTimeSec(0);
        setDurationSec(0);
        return;
      }

      const expected = getExpectedPositionSec();

      if (current.currentTrack.sourceType === 'mp3') {
        const activeDeck =
          activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
        if (activeDeck) {
          const deckDur = Number.isFinite(activeDeck.duration)
            ? activeDeck.duration
            : current.currentTrack.durationSec || 0;
          setDurationSec(deckDur);
          setDisplayTimeSec(activeDeck.currentTime || expected);

          if (
            isHost &&
            current.isPlaying &&
            current.crossfadeSec > 0 &&
            deckDur > current.crossfadeSec + 2 &&
            deckDur - activeDeck.currentTime <= current.crossfadeSec &&
            autoAdvanceLockRef.current !== current.currentTrack.id
          ) {
            autoAdvanceLockRef.current = current.currentTrack.id;
            onHostCommand('next', { positionSec: activeDeck.currentTime });
          }

          if (!isHost && listenerUnlocked && current.isPlaying && !activeDeck.paused) {
            const drift = expected - activeDeck.currentTime;
            const absDrift = Math.abs(drift);
            if (absDrift > 2.2) {
              activeDeck.playbackRate = 1.0;
              activeDeck.currentTime = expected;
            } else if (absDrift > 0.8) {
              activeDeck.playbackRate = drift > 0 ? 1.03 : 0.97;
            } else if (activeDeck.playbackRate !== 1.0) {
              activeDeck.playbackRate = 1.0;
            }
          } else if (activeDeck.playbackRate !== 1.0) {
            activeDeck.playbackRate = 1.0;
          }
        }
      } else if (current.currentTrack.sourceType === 'youtube') {
        const yt = ytPlayerRef.current;
        const ytDur = yt?.getDuration() || ytDurationSec || current.currentTrack.durationSec || 0;
        const ytPos = yt?.getCurrentTime() || 0;
        setDurationSec(ytDur);

        if (ytDur > 0) {
          setDisplayTimeSec(Math.min(ytPos > 0 ? ytPos : expected, ytDur));
        } else {
          setDisplayTimeSec(ytPos > 0 ? ytPos : expected);
        }

        // Evita auto-advance falso em lives 24/7 do YouTube (DVR > 4h fica colado no final)
        if (
          isHost &&
          current.isPlaying &&
          ytDur > 5 &&
          ytDur < 14400 &&
          ytPos >= ytDur - 1.5 &&
          autoAdvanceLockRef.current !== current.currentTrack.id
        ) {
          autoAdvanceLockRef.current = current.currentTrack.id;
          onHostCommand('next', { positionSec: 0 });
        }

        if (!isHost && listenerUnlocked && current.isPlaying && yt) {
          const diff = Math.abs(ytPos - expected);
          if (diff > 2.5 && ytPos > 0 && (ytDur === 0 || expected < ytDur - 1)) {
            yt.seekTo(expected);
          }
        }
      }
    }, 500);

    return () => window.clearInterval(interval);
  }, [
    roomState,
    isHost,
    listenerUnlocked,
    ytDurationSec,
    deckARef,
    deckBRef,
    activeDeckRef,
    ytPlayerRef,
    autoAdvanceLockRef,
    getExpectedPositionSec,
    onHostCommand,
  ]);

  const knownDuration = durationSec > 0;
  const clampedDisplay = knownDuration ? Math.min(displayTimeSec, durationSec) : displayTimeSec;
  const safeTrackTitle = stripEmoji(roomState?.currentTrack?.title) || 'Nenhuma faixa selecionada';
  const safeSceneName = stripEmoji(activeScene?.name) || 'Sem cena ativa';

  return (
    <footer className="fixed bottom-0 inset-x-0 z-30 border-t border-border-default bg-bg-base/90 px-6 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-6">
        {/* Informacao da faixa e cena atual */}
        <div className="flex items-center gap-3.5 min-w-0 w-1/3">
          <div
            className={`w-10 h-10 rounded-sharp border flex items-center justify-center shrink-0 ${
              roomState?.isPlaying
                ? 'bg-accent text-accent-ink border-accent'
                : 'bg-bg-surface text-ink-primary border-border-default'
            }`}
          >
            <SceneIcon value={activeScene?.emoji} className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {roomState?.isPlaying && (
                <EqualizerBars active={Boolean(roomState?.isPlaying)} />
              )}
              <p className="text-sm font-medium text-ink-primary truncate">
                {safeTrackTitle}
              </p>
            </div>
            <p className="text-xs text-ink-dim truncate mt-0.5">
              {safeSceneName}
              {roomState?.currentTrack?.sourceType === 'youtube'
                ? ' · YouTube'
                : roomState?.currentTrack
                ? ' · Áudio local'
                : ''}
            </p>
          </div>
        </div>

        {/* Controles de transporte + barra de progresso */}
        <div className="flex flex-col items-center gap-2 flex-1 max-w-xl">
          <div className="flex items-center gap-2.5">
            {isHost && (
              <button
                type="button"
                onClick={() => onHostCommand('set_shuffle', { shuffle: !roomState?.shuffle })}
                aria-label="Alternar ordem aleatória"
                aria-pressed={Boolean(roomState?.shuffle)}
                className={`ui-transition p-1.5 rounded-sharp border ${
                  roomState?.shuffle
                    ? 'bg-accent text-accent-ink border-accent'
                    : 'border-transparent text-ink-muted hover:text-ink-primary hover:border-border-default'
                }`}
                title="Ordem aleatória"
              >
                <Shuffle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => {
                  onEnsureUnlocked();
                  onHostCommand('prev', { positionSec: 0 });
                }}
                aria-label="Faixa anterior"
                className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
                title="Faixa anterior"
              >
                <SkipBack className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}

            <AnimatedPlayButton
              isPlaying={Boolean(roomState?.isPlaying)}
              disabled={!isHost}
              size="md"
              onClick={() => {
                if (!isHost) return;
                onEnsureUnlocked();
                if (roomState?.isPlaying) {
                  onHostCommand('pause', { positionSec: clampedDisplay });
                } else {
                  onHostCommand('play', { positionSec: clampedDisplay });
                }
              }}
              title={
                isHost
                  ? roomState?.isPlaying
                    ? 'Pausar sala (Espaço)'
                    : 'Reproduzir sala (Espaço)'
                  : 'Reprodução controlada pelo mestre'
              }
            />

            {isHost && (
              <button
                type="button"
                onClick={() => {
                  onEnsureUnlocked();
                  onHostCommand('next', { positionSec: 0 });
                }}
                aria-label="Próxima faixa"
                className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
                title="Próxima faixa"
              >
                <SkipForward className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => {
                  const order: RepeatMode[] = ['playlist', 'track', 'none'];
                  const nextMode =
                    order[
                      (order.indexOf(roomState?.repeatMode || 'playlist') + 1) % order.length
                    ];
                  onHostCommand('set_repeat', { repeatMode: nextMode });
                }}
                aria-label={`Modo de repetição: ${
                  roomState?.repeatMode === 'track'
                    ? 'Faixa'
                    : roomState?.repeatMode === 'playlist'
                    ? 'Playlist'
                    : 'Desativado'
                }`}
                className={`ui-transition p-1.5 rounded-sharp border ${
                  roomState?.repeatMode && roomState.repeatMode !== 'none'
                    ? 'bg-accent text-accent-ink border-accent'
                    : 'border-transparent text-ink-muted hover:text-ink-primary hover:border-border-default'
                }`}
                title={`Repetição: ${
                  roomState?.repeatMode === 'track'
                    ? 'Faixa'
                    : roomState?.repeatMode === 'playlist'
                    ? 'Playlist'
                    : 'Desativado'
                }`}
              >
                {roomState?.repeatMode === 'track' ? (
                  <Repeat1 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Repeat className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          <div className="w-full flex items-center gap-3">
            <span className="text-xs tabular-nums text-ink-muted w-11 text-right">
              {formatTime(clampedDisplay)}
            </span>
            {knownDuration ? (
              <input
                type="range"
                aria-label="Progresso da faixa"
                min={0}
                max={durationSec}
                step={0.5}
                value={clampedDisplay}
                disabled={!isHost}
                onChange={(e) => {
                  if (!isHost) return;
                  const targetSec = parseFloat(e.target.value);
                  setDisplayTimeSec(targetSec);
                  onHostCommand('seek', { positionSec: targetSec });
                }}
                className="flex-1 cursor-pointer disabled:cursor-default"
              />
            ) : (
              <div
                className="flex-1 h-[2px] bg-border-default overflow-hidden"
                aria-label={
                  roomState?.currentTrack ? 'Transmissão contínua ou ao vivo' : 'Sem faixa ativa'
                }
              >
                {roomState?.currentTrack && (
                  <div className="h-full w-full bg-ink-primary opacity-70" />
                )}
              </div>
            )}
            <span className="text-xs tabular-nums text-ink-dim w-16">
              {knownDuration
                ? formatTime(durationSec)
                : roomState?.currentTrack
                ? 'Ao vivo'
                : '0:00'}
            </span>
          </div>
        </div>

        {/* Volume local do dispositivo (oculto na tela do Ouvinte para evitar duplicidade) */}
        <div className="flex items-center justify-end gap-2.5 w-1/3">
          {showVolumeControl ? (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={localMuted ? 'Reativar volume local' : 'Silenciar volume local'}
                aria-pressed={localMuted}
                className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
                title={localMuted ? 'Reativar som' : 'Silenciar'}
              >
                {localMuted || localVolume === 0 ? (
                  <VolumeX className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume local da reprodução"
                min={0}
                max={1}
                step={0.02}
                value={localMuted ? 0 : localVolume}
                onChange={(e) => onLocalVolumeChange(parseFloat(e.target.value))}
                className="w-28 cursor-pointer"
                title="Volume local (apenas no seu navegador)"
              />
              <span className="text-xs tabular-nums text-ink-muted w-9 text-right">
                {localMuted ? '0%' : `${Math.round(localVolume * 100)}%`}
              </span>
            </>
          ) : (
            <span className="text-xs text-ink-dim">
              Volume no painel acima
            </span>
          )}
        </div>
      </div>
    </footer>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Radio,
  CloudRain,
} from 'lucide-react';
import type { ActiveSceneSummary, RepeatMode, RoomPlaybackState } from '../types';
import { AnimatedPlayButton } from './AnimatedPlayButton';
import type { YouTubePlayerHandle } from './YouTubeEmbedPlayer';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export interface PlayerBarProps {
  roomState: RoomPlaybackState | null;
  activeScene: ActiveSceneSummary | null;
  isHost: boolean;
  listenerUnlocked: boolean;
  showVolumeControl: boolean;
  localVolume: number;
  localMuted: boolean;
  onToggleMute: () => void;
  onLocalVolumeChange: (v: number) => void;
  deckARef: React.RefObject<HTMLAudioElement | null>;
  deckBRef: React.RefObject<HTMLAudioElement | null>;
  activeDeckRef: React.RefObject<'A' | 'B'>;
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
      | 'set_volume'
      | 'set_shuffle'
      | 'set_repeat',
    extra?: Record<string, unknown>
  ) => void;
  onEnsureUnlocked: () => void;
  onReportPositionRef?: React.MutableRefObject<() => number>;
  ytDurationSec?: number;
}

/**
 * Isolated bottom player bar.
 * Runs its own 500ms progress ticker + drift guard + crossfade pre-end trigger
 * so App.tsx never re-renders at 2Hz.
 */
export const PlayerBar: React.FC<PlayerBarProps> = React.memo(
  ({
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
    ytDurationSec = 0,
  }) => {
    const [displayPositionSec, setDisplayPositionSec] = useState<number>(
      roomState?.positionSec || 0
    );
    const [displayDurationSec, setDisplayDurationSec] = useState<number>(
      roomState?.currentTrack?.durationSec || 0
    );

    const lastDriftCorrectionRef = useRef<number>(0);
    const positionRef = useRef<number>(displayPositionSec);

    useEffect(() => {
      positionRef.current = displayPositionSec;
    }, [displayPositionSec]);

    useEffect(() => {
      if (onReportPositionRef) {
        onReportPositionRef.current = () => positionRef.current;
      }
    }, [onReportPositionRef]);

    // Sync discrete updates from roomState (track change, pause, explicit seek)
    useEffect(() => {
      if (!roomState) return;
      if (!roomState.isPlaying) {
        setDisplayPositionSec(roomState.positionSec || 0);
      }
      if (roomState.currentTrack?.durationSec && roomState.currentTrack.durationSec > 0) {
        setDisplayDurationSec(roomState.currentTrack.durationSec);
      } else if (!roomState.currentTrack) {
        setDisplayPositionSec(0);
        setDisplayDurationSec(0);
      }
    }, [
      roomState?.currentTrack?.id,
      roomState?.currentTrack?.durationSec,
      roomState?.isPlaying,
      roomState?.positionSec,
    ]);

    useEffect(() => {
      if (ytDurationSec > 0) {
        setDisplayDurationSec(ytDurationSec);
      }
    }, [ytDurationSec]);

    // Isolated 500ms ticker for progress bar, listener drift check, and host crossfade pre-advance
    useEffect(() => {
      const timer = window.setInterval(() => {
        if (!roomState || !roomState.currentTrack) return;

        const activeDeck =
          activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;

        if (roomState.currentTrack.sourceType === 'mp3' && activeDeck) {
          const cur = activeDeck.currentTime || 0;
          const dur =
            Number.isFinite(activeDeck.duration) && activeDeck.duration > 0
              ? activeDeck.duration
              : roomState.currentTrack.durationSec || 0;

          if (roomState.isPlaying) {
            setDisplayPositionSec(cur);
          }
          if (dur > 0) {
            setDisplayDurationSec(dur);
          }

          // Smooth listener drift correction:
          // - |drift| > 2.5s: hard seek (with 3s cooldown)
          // - 0.8s <= |drift| <= 2.5s: gentle playbackRate nudge (1.04 / 0.96)
          // - |drift| < 0.35s: restore 1.0x
          const nowMs = Date.now();
          if (
            !isHost &&
            listenerUnlocked &&
            roomState.isPlaying &&
            activeDeck.readyState >= 2
          ) {
            const expected = getExpectedPositionSec();
            const withinDuration = dur === 0 || expected < dur - 0.3;
            if (withinDuration) {
              const signedDrift = expected - cur;
              const absDrift = Math.abs(signedDrift);
              if (absDrift > 2.5 && nowMs - lastDriftCorrectionRef.current > 3000) {
                activeDeck.playbackRate = 1;
                activeDeck.currentTime = expected;
                lastDriftCorrectionRef.current = nowMs;
              } else if (absDrift >= 0.8) {
                const desiredRate = signedDrift > 0 ? 1.04 : 0.96;
                if (activeDeck.playbackRate !== desiredRate) {
                  activeDeck.playbackRate = desiredRate;
                }
              } else if (absDrift < 0.35 && activeDeck.playbackRate !== 1) {
                activeDeck.playbackRate = 1;
              }
            } else if (activeDeck.playbackRate !== 1) {
              activeDeck.playbackRate = 1;
            }
          } else if (activeDeck.playbackRate !== 1) {
            activeDeck.playbackRate = 1;
          }

          if (
            isHost &&
            roomState.isPlaying &&
            dur > 4 &&
            roomState.crossfadeSec > 0 &&
            dur - cur <= roomState.crossfadeSec &&
            autoAdvanceLockRef.current !== roomState.currentTrack.id
          ) {
            autoAdvanceLockRef.current = roomState.currentTrack.id;
            onHostCommand('next', { positionSec: cur });
          }
        } else if (roomState.currentTrack.sourceType === 'youtube' && ytPlayerRef.current) {
          const cur = ytPlayerRef.current.getCurrentTime();
          const dur = ytPlayerRef.current.getDuration();
          if (roomState.isPlaying && cur >= 0) {
            setDisplayPositionSec(cur);
          }
          if (dur > 0) {
            setDisplayDurationSec(dur);
          }

          const nowMs = Date.now();
          if (
            !isHost &&
            listenerUnlocked &&
            roomState.isPlaying &&
            nowMs - lastDriftCorrectionRef.current > 4000
          ) {
            const expected = getExpectedPositionSec();
            // Respect durationSec === 0 cap rule: only cap against dur when dur > 0
            if (dur === 0 || expected < dur - 0.5) {
              if (Math.abs(cur - expected) > 2.0) {
                ytPlayerRef.current.seekTo(expected);
                lastDriftCorrectionRef.current = nowMs;
              }
            }
          }
        }
      }, 500);

      return () => window.clearInterval(timer);
    }, [
      roomState,
      isHost,
      listenerUnlocked,
      deckARef,
      deckBRef,
      activeDeckRef,
      ytPlayerRef,
      autoAdvanceLockRef,
      getExpectedPositionSec,
      onHostCommand,
    ]);

    return (
      <footer className="fixed bottom-0 inset-x-0 z-40 border-t border-border-subtle bg-bg-base/95 backdrop-blur-lg px-6 py-3 shadow-card-elevated">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          {/* Left: Current Track & Scene */}
          <div className="flex items-center gap-3 min-w-0 w-1/3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {activeScene && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold shrink-0 bg-accent/20 border border-accent/35 text-ink-primary">
                    <span aria-hidden="true">{activeScene.emoji}</span> {activeScene.name}
                  </span>
                )}
                <p className="text-sm font-bold text-ink-primary truncate">
                  {roomState?.currentTrack?.title || 'Nenhuma faixa selecionada'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-ink-secondary mt-0.5">
                <span>
                  {roomState?.currentTrack
                    ? roomState.currentTrack.sourceType === 'youtube'
                      ? 'YouTube IFrame sincronizado'
                      : 'Áudio local sincronizado'
                    : isHost
                    ? 'Selecione uma cena para iniciar'
                    : 'Aguardando o mestre disparar uma cena'}
                </span>
                {roomState?.ambientIsPlaying && roomState?.ambientTrack && (
                  <span className="text-accent-text truncate font-medium inline-flex items-center gap-1">
                    <CloudRain className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{roomState.ambientTrack.title}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Center: Transport Controls & Seek Bar */}
          <div className="flex flex-col items-center w-2/5 space-y-1.5">
            {isHost ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onHostCommand('set_shuffle')}
                  aria-pressed={Boolean(roomState?.shuffle)}
                  aria-label="Alternar reprodução aleatória"
                  className={`taste-btn p-1.5 rounded-md ${
                    roomState?.shuffle
                      ? 'text-white bg-accent shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                  title="Embaralhar"
                >
                  <Shuffle className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onEnsureUnlocked();
                    onHostCommand('prev');
                  }}
                  aria-label="Faixa anterior"
                  className="taste-btn p-1.5 rounded-md text-ink-primary hover:text-white bg-bg-elevated hover:bg-bg-hover"
                  title="Anterior"
                >
                  <SkipBack className="w-4 h-4" aria-hidden="true" />
                </button>

                <AnimatedPlayButton
                  isPlaying={Boolean(roomState?.isPlaying)}
                  onToggle={() => {
                    onEnsureUnlocked();
                    if (roomState?.isPlaying) {
                      onHostCommand('pause', { positionSec: positionRef.current });
                    } else {
                      onHostCommand('play', { positionSec: positionRef.current });
                    }
                  }}
                  title={roomState?.isPlaying ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)'}
                />

                <button
                  type="button"
                  onClick={() => {
                    onEnsureUnlocked();
                    onHostCommand('next');
                  }}
                  aria-label="Próxima faixa"
                  className="taste-btn p-1.5 rounded-md text-ink-primary hover:text-white bg-bg-elevated hover:bg-bg-hover"
                  title="Próxima faixa"
                >
                  <SkipForward className="w-4 h-4" aria-hidden="true" />
                </button>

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
                  className={`taste-btn p-1.5 rounded-md ${
                    roomState?.repeatMode && roomState.repeatMode !== 'none'
                      ? 'text-white bg-accent shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                  title={`Repetir: ${
                    roomState?.repeatMode === 'track'
                      ? 'Faixa'
                      : roomState?.repeatMode === 'playlist'
                      ? 'Playlist'
                      : 'Desativado'
                  }`}
                >
                  {roomState?.repeatMode === 'track' ? (
                    <Repeat1 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Repeat className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : (
              <div className="text-xs text-accent-text font-semibold flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sincronia ao vivo com o anfitrião</span>
              </div>
            )}

            {/* Progress Bar */}
            <div className="w-full flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-ink-secondary">
              <span className="w-10 text-right text-ink-primary">
                {formatTime(displayPositionSec)}
              </span>
              <input
                type="range"
                aria-label="Posição da faixa"
                min={0}
                max={Math.max(displayDurationSec, 1)}
                step={0.5}
                disabled={!isHost || !roomState?.currentTrack}
                value={Math.min(displayPositionSec, Math.max(displayDurationSec, 1))}
                onChange={(e) => {
                  const target = parseFloat(e.target.value);
                  setDisplayPositionSec(target);
                  onHostCommand('seek', { positionSec: target });
                }}
                className="flex-1 cursor-pointer disabled:cursor-default h-1.5 rounded-lg"
              />
              <span className="w-10">{formatTime(displayDurationSec)}</span>
            </div>
          </div>

          {/* Right: Master Volume (hidden when Listener stage already shows the single volume control) */}
          <div className="flex items-center justify-end gap-3 w-1/4">
            {showVolumeControl && (
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={localMuted}
                  aria-label={localMuted ? 'Ativar som' : 'Silenciar som'}
                  className="taste-btn p-2 rounded-md text-ink-primary hover:text-white bg-bg-elevated hover:bg-bg-hover"
                  title={localMuted ? 'Desmutar' : 'Silenciar'}
                >
                  {localMuted ? (
                    <VolumeX className="w-4 h-4 text-accent-text" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <div className="w-28 flex flex-col">
                  <span className="text-[11px] font-medium text-ink-secondary">
                    {isHost ? 'Volume da sala' : 'Seu volume'}
                  </span>
                  <input
                    type="range"
                    aria-label={isHost ? 'Volume da sala' : 'Seu volume de ouvinte'}
                    min={0}
                    max={1}
                    step={0.02}
                    value={
                      localMuted
                        ? 0
                        : isHost
                        ? roomState?.volume ?? 0.85
                        : localVolume
                    }
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (isHost) {
                        if (localMuted) onToggleMute();
                        onHostCommand('set_volume', { volume: v });
                      } else {
                        onLocalVolumeChange(v);
                      }
                    }}
                    className="w-full cursor-pointer"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </footer>
    );
  }
);

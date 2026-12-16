import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YTPlayerInstance {
  loadVideoById?: (videoId: string, startSeconds?: number) => void;
  cueVideoById?: (videoId: string, startSeconds?: number) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume?: (volume: number) => void;
  getVolume?: () => number;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  destroy?: () => void;
}

export interface YouTubePlayerHandle {
  loadVideo: (videoId: string, startSec: number, autoPlay: boolean) => void;
  play: () => void;
  pause: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol0to1: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
}

interface Props {
  active: boolean;
  unlocked: boolean;
  label?: string;
  inline?: boolean;
  onEnded: () => void;
  onDurationChange: (durationSec: number) => void;
  onError?: (code: number, message: string) => void;
  onVisibilityResync?: () => void;
  onAutoplayBlocked?: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'ID de vídeo do YouTube inválido.';
    case 5:
      return 'Erro de reprodução HTML5 no player do YouTube.';
    case 100:
      return 'Vídeo removido ou privado no YouTube (código 100).';
    case 101:
    case 150:
      return `O criador bloqueou a incorporação deste vídeo fora do YouTube (código ${code}).`;
    default:
      return `Erro no player do YouTube (código ${code}).`;
  }
}

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      resolve();
    };
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    } else if (window.YT && typeof window.YT.Player === 'function') {
      resolve();
    }
  });

  return ytApiPromise;
}

export const YouTubeEmbedPlayer = forwardRef<YouTubePlayerHandle, Props>(
  (
    {
      active,
      unlocked,
      label = 'Player YouTube',
      inline = false,
      onEnded,
      onDurationChange,
      onError,
      onVisibilityResync,
      onAutoplayBlocked,
    },
    ref
  ) => {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const readyRef = useRef<boolean>(false);
    const initializingRef = useRef<boolean>(false);
    const currentVideoIdRef = useRef<string | null>(null);
    const desiredVolumeRef = useRef<number>(85);
    const autoplayCheckTimerRef = useRef<number | null>(null);
    const pendingCommandRef = useRef<{
      videoId: string;
      startSec: number;
      autoPlay: boolean;
    } | null>(null);

    // Keep latest callbacks in refs so YT.Player is never torn down on parent updates
    const activeRef = useRef(active);
    const unlockedRef = useRef(unlocked);
    const onEndedRef = useRef(onEnded);
    const onDurationChangeRef = useRef(onDurationChange);
    const onErrorRef = useRef(onError);
    const onVisibilityResyncRef = useRef(onVisibilityResync);
    const onAutoplayBlockedRef = useRef(onAutoplayBlocked);

    useEffect(() => {
      activeRef.current = active;
      unlockedRef.current = unlocked;
      onEndedRef.current = onEnded;
      onDurationChangeRef.current = onDurationChange;
      onErrorRef.current = onError;
      onVisibilityResyncRef.current = onVisibilityResync;
      onAutoplayBlockedRef.current = onAutoplayBlocked;
    }, [
      active,
      unlocked,
      onEnded,
      onDurationChange,
      onError,
      onVisibilityResync,
      onAutoplayBlocked,
    ]);

    const clearAutoplayWatchdog = () => {
      if (autoplayCheckTimerRef.current !== null) {
        window.clearTimeout(autoplayCheckTimerRef.current);
        autoplayCheckTimerRef.current = null;
      }
    };

    const armAutoplayWatchdog = (player: YTPlayerInstance, expectedVideoId: string) => {
      clearAutoplayWatchdog();
      autoplayCheckTimerRef.current = window.setTimeout(() => {
        autoplayCheckTimerRef.current = null;
        if (!activeRef.current || !unlockedRef.current) return;
        if (currentVideoIdRef.current !== expectedVideoId) return;
        try {
          const state =
            typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
          // -1 (unstarted) or 5 (cued) after autoPlay request usually signals browser autoplay block
          if (state === -1 || state === 5) {
            onAutoplayBlockedRef.current?.();
          }
        } catch {
          // ignore
        }
      }, 2800);
    };

    const applyCommandToReadyPlayer = (
      player: YTPlayerInstance,
      cmd: { videoId: string; startSec: number; autoPlay: boolean }
    ) => {
      try {
        if (typeof player.setVolume === 'function') {
          player.setVolume(desiredVolumeRef.current);
        }
        if (currentVideoIdRef.current !== cmd.videoId) {
          currentVideoIdRef.current = cmd.videoId;
          const safeStart = Math.max(0, cmd.startSec || 0);
          if (cmd.autoPlay && typeof player.loadVideoById === 'function') {
            player.loadVideoById(cmd.videoId, safeStart);
            armAutoplayWatchdog(player, cmd.videoId);
          } else if (typeof player.cueVideoById === 'function') {
            clearAutoplayWatchdog();
            player.cueVideoById(cmd.videoId, safeStart);
          }
        } else {
          const cur =
            typeof player.getCurrentTime === 'function' ? player.getCurrentTime() || 0 : 0;
          const playerState =
            typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;

          if (
            cmd.startSec >= 0 &&
            Math.abs(cur - cmd.startSec) > 2.5 &&
            typeof player.seekTo === 'function'
          ) {
            player.seekTo(cmd.startSec, true);
          }
          if (
            cmd.autoPlay &&
            playerState !== 1 &&
            playerState !== 3 &&
            typeof player.playVideo === 'function'
          ) {
            player.playVideo();
            armAutoplayWatchdog(player, cmd.videoId);
          } else if (
            !cmd.autoPlay &&
            (playerState === 1 || playerState === 3) &&
            typeof player.pauseVideo === 'function'
          ) {
            clearAutoplayWatchdog();
            player.pauseVideo();
          }
        }
      } catch (err) {
        console.warn('[YouTubePlayer] Aviso ao executar comando no player:', err);
      }
    };

    const ensurePlayerInitialized = (
      initialVideoId: string,
      startSec: number,
      autoPlay: boolean
    ) => {
      if (readyRef.current && playerRef.current) {
        applyCommandToReadyPlayer(playerRef.current, {
          videoId: initialVideoId,
          startSec,
          autoPlay,
        });
        return;
      }

      pendingCommandRef.current = { videoId: initialVideoId, startSec, autoPlay };
      if (initializingRef.current) return;
      initializingRef.current = true;

      loadYouTubeIframeApi().then(() => {
        if (!wrapperRef.current || !window.YT || typeof window.YT.Player !== 'function') {
          initializingRef.current = false;
          return;
        }

        wrapperRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        wrapperRef.current.appendChild(mountNode);

        const initCmd = pendingCommandRef.current || {
          videoId: initialVideoId,
          startSec,
          autoPlay,
        };
        currentVideoIdRef.current = initCmd.videoId;

        new window.YT.Player(mountNode, {
          width: '200',
          height: '200',
          videoId: initCmd.videoId,
          host: 'https://www.youtube.com',
          playerVars: {
            autoplay: initCmd.autoPlay ? 1 : 0,
            start: Math.floor(Math.max(0, initCmd.startSec || 0)),
            controls: 1,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              const instance = event.target;
              playerRef.current = instance;
              readyRef.current = true;
              initializingRef.current = false;

              if (typeof instance.setVolume === 'function') {
                instance.setVolume(desiredVolumeRef.current);
              }

              if (pendingCommandRef.current) {
                const cmd = pendingCommandRef.current;
                pendingCommandRef.current = null;
                applyCommandToReadyPlayer(instance, cmd);
              }
            },
            onStateChange: (event) => {
              if (event.data === 1 || event.data === 3) {
                clearAutoplayWatchdog();
              }
              if (event.data === 0) {
                clearAutoplayWatchdog();
                onEndedRef.current();
              } else if (event.data === 1 && event.target) {
                const dur =
                  typeof event.target.getDuration === 'function'
                    ? event.target.getDuration() || 0
                    : 0;
                if (dur > 0) onDurationChangeRef.current(dur);
              }
            },
            onError: (event) => {
              clearAutoplayWatchdog();
              const code = typeof event?.data === 'number' ? event.data : -1;
              const message = describeYouTubeError(code);
              console.warn(`[YouTubePlayer] Erro ${code}: ${message}`);
              onErrorRef.current?.(code, message);
            },
          },
        });
      });
    };

    // Resync playback when returning to a backgrounded browser tab
    useEffect(() => {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible' && activeRef.current && unlockedRef.current) {
          onVisibilityResyncRef.current?.();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }, []);

    // Cleanup player instance on unmount
    useEffect(() => {
      return () => {
        clearAutoplayWatchdog();
        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          try {
            playerRef.current.destroy();
          } catch {
            // ignore
          }
        }
        playerRef.current = null;
        readyRef.current = false;
        initializingRef.current = false;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      loadVideo(videoId: string, startSec: number, autoPlay: boolean) {
        if (!videoId) return;
        ensurePlayerInitialized(videoId, startSec, autoPlay);
      },
      play() {
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.playVideo === 'function') {
          player.playVideo();
        }
      },
      pause() {
        clearAutoplayWatchdog();
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.pauseVideo === 'function') {
          player.pauseVideo();
        }
      },
      seekTo(sec: number) {
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.seekTo === 'function') {
          player.seekTo(sec, true);
        }
      },
      setVolume(vol0to1: number) {
        const vol100 = Math.round(Math.max(0, Math.min(1, vol0to1)) * 100);
        desiredVolumeRef.current = vol100;
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.setVolume === 'function') {
          player.setVolume(vol100);
        }
      },
      getCurrentTime() {
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.getCurrentTime === 'function') {
          return player.getCurrentTime() || 0;
        }
        return 0;
      },
      getDuration() {
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.getDuration === 'function') {
          return player.getDuration() || 0;
        }
        return 0;
      },
      getPlayerState() {
        const player = playerRef.current;
        if (readyRef.current && player && typeof player.getPlayerState === 'function') {
          return player.getPlayerState();
        }
        return -1;
      },
    }));

    const isVisible = active && unlocked;

    const frame = (
      <div
        className={`flex flex-col gap-2 transition-opacity duration-200 ${
          isVisible
            ? 'opacity-100 pointer-events-auto'
            : 'w-0 h-0 overflow-hidden opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isVisible}
      >
        {isVisible && (
          <span className="text-xs text-ink-dim truncate">
            {label}
          </span>
        )}
        <div
          className={`overflow-hidden rounded-sharp border border-border-default bg-bg-surface grayscale ${
            isVisible ? 'w-[200px] h-[200px]' : 'w-0 h-0 border-0'
          }`}
          title={`${label} (YouTube IFrame API)`}
        >
          <div ref={wrapperRef} className="w-[200px] h-[200px]" />
        </div>
      </div>
    );

    if (inline) {
      return frame;
    }

    return (
      <aside
        aria-label={label}
        aria-hidden={!isVisible}
        className={`shrink-0 overflow-hidden bg-bg-base transition-opacity duration-200 ${
          isVisible
            ? 'w-[240px] border-l border-border-default p-5 pb-32 flex flex-col justify-end gap-2.5 opacity-100 pointer-events-auto'
            : 'w-0 h-0 p-0 border-0 opacity-0 pointer-events-none'
        }`}
      >
        {frame}
      </aside>
    );
  }
);

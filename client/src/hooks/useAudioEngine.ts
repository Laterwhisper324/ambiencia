import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomPlaybackState } from '../types';
import { getTrackStreamUrl } from '../services/api';
import type { YouTubePlayerHandle } from '../components/YouTubeEmbedPlayer';

interface UseAudioEngineOptions {
  roomState: RoomPlaybackState | null;
  roomStateRef: React.RefObject<RoomPlaybackState | null>;
  isHostRef: React.RefObject<boolean>;
  localVolume: number;
  localAmbientVolume?: number;
  useSeparateAmbientVolume?: boolean;
  localMuted: boolean;
  listenerUnlocked: boolean;
  listenerUnlockedRef: React.MutableRefObject<boolean>;
  getExpectedPositionSec: () => number;
  onAutoplayBlocked: () => void;
  onTrackChangedResetErrors: () => void;
}

/**
 * Dual-Deck MP3 Crossfade Engine + Smooth Ambient Layer + YouTube IFrame Bridge.
 * - Uses live target volume refs so volume sliders stay responsive mid-crossfade.
 * - Always cancels previous fades and silences inactive decks to prevent overlap leaks on rapid scene switches.
 * - Detects browser NotAllowedError autoplay rejections cleanly.
 */
export function useAudioEngine({
  roomState,
  roomStateRef,
  isHostRef,
  localVolume,
  localAmbientVolume = 1,
  useSeparateAmbientVolume = false,
  localMuted,
  listenerUnlocked,
  listenerUnlockedRef,
  getExpectedPositionSec,
  onAutoplayBlocked,
  onTrackChangedResetErrors,
}: UseAudioEngineOptions) {
  const [isCrossfading, setIsCrossfading] = useState<boolean>(false);

  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const activeTrackIdRef = useRef<string | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const autoAdvanceLockRef = useRef<string | null>(null);

  const ambientAudioRef = useRef<HTMLAudioElement | null>(null);
  const ambientYtPlayerRef = useRef<YouTubePlayerHandle | null>(null);
  const activeAmbientIdRef = useRef<string | null>(null);
  const ambientFadeTimerRef = useRef<number | null>(null);

  const ytPlayerRef = useRef<YouTubePlayerHandle | null>(null);
  const lastDriftCorrectionRef = useRef<number>(0);

  const effectiveMusicVolRef = useRef<number>(0.85);
  const effectiveAmbientVolRef = useRef<number>(0.35);

  const localVolumeRef = useRef<number>(localVolume);
  const localAmbientVolumeRef = useRef<number>(localAmbientVolume);
  const useSeparateAmbientRef = useRef<boolean>(useSeparateAmbientVolume);
  const localMutedRef = useRef<boolean>(localMuted);

  localVolumeRef.current = localVolume;
  localAmbientVolumeRef.current = localAmbientVolume;
  useSeparateAmbientRef.current = useSeparateAmbientVolume;
  localMutedRef.current = localMuted;

  const computeEffectiveMusicVolume = useCallback(
    (state: RoomPlaybackState | null): number => {
      if (localMutedRef.current) return 0;
      const roomVol = state?.volume ?? 0.85;
      return Math.max(0, Math.min(1, roomVol * localVolumeRef.current));
    },
    []
  );

  const computeEffectiveAmbientVolume = useCallback(
    (state: RoomPlaybackState | null): number => {
      if (localMutedRef.current) return 0;
      const ambVol = state?.ambientVolume ?? 0.35;
      const scale = useSeparateAmbientRef.current
        ? localAmbientVolumeRef.current
        : localVolumeRef.current;
      return Math.max(0, Math.min(1, ambVol * scale));
    },
    []
  );

  useEffect(() => {
    effectiveMusicVolRef.current = computeEffectiveMusicVolume(roomState);
    effectiveAmbientVolRef.current = computeEffectiveAmbientVolume(roomState);
  }, [
    roomState,
    localVolume,
    localAmbientVolume,
    useSeparateAmbientVolume,
    localMuted,
    computeEffectiveMusicVolume,
    computeEffectiveAmbientVolume,
  ]);

  const safePlayAudio = useCallback(
    (el: HTMLAudioElement) => {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          if (errName === 'NotAllowedError') {
            onAutoplayBlocked();
          }
        });
      }
    },
    [onAutoplayBlocked]
  );

  const cancelAmbientFade = useCallback(() => {
    if (ambientFadeTimerRef.current !== null) {
      window.clearInterval(ambientFadeTimerRef.current);
      ambientFadeTimerRef.current = null;
    }
  }, []);

  const fadeAmbientTo = useCallback(
    (ambAudio: HTMLAudioElement, getTargetVol: () => number, pauseWhenDone: boolean) => {
      cancelAmbientFade();
      const startVol = ambAudio.volume;
      const steps = 16;
      const stepMs = 40;
      let step = 0;

      ambientFadeTimerRef.current = window.setInterval(() => {
        step += 1;
        const progress = Math.min(1, step / steps);
        const endVol = pauseWhenDone ? 0 : getTargetVol();
        ambAudio.volume = Math.max(0, Math.min(1, startVol + (endVol - startVol) * progress));

        if (progress >= 1) {
          cancelAmbientFade();
          if (pauseWhenDone) {
            ambAudio.pause();
            ambAudio.volume = 0;
          }
        }
      }, stepMs);
    },
    [cancelAmbientFade]
  );

  const cancelMusicCrossfade = useCallback((pauseInactiveDeck = false) => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
      setIsCrossfading(false);
    }
    if (pauseInactiveDeck) {
      const inactiveDeck =
        activeDeckRef.current === 'A' ? deckBRef.current : deckARef.current;
      if (inactiveDeck) {
        inactiveDeck.pause();
        inactiveDeck.playbackRate = 1;
        inactiveDeck.volume = 0;
      }
    }
  }, []);

  const applyPlaybackStateToEngines = useCallback(
    (state: RoomPlaybackState, forceFadeTransition = false, allowHostSeek = false) => {
      if (!listenerUnlockedRef.current) return;

      const deckA = deckARef.current;
      const deckB = deckBRef.current;
      if (!deckA || !deckB) return;

      effectiveMusicVolRef.current = computeEffectiveMusicVolume(state);
      effectiveAmbientVolRef.current = computeEffectiveAmbientVolume(state);

      const targetVol = effectiveMusicVolRef.current;
      const expectedPos = getExpectedPositionSec();
      const track = state.currentTrack;

      // 1. Ambient Sound Layer (supports BOTH local MP3/M4A AND YouTube library tracks in loop)
      const ambAudio = ambientAudioRef.current;
      const ambTrack = state.ambientTrack;

      if (ambTrack && ambTrack.sourceType === 'youtube' && ambTrack.youtubeId) {
        // Silence MP3 ambient element when switching to a YouTube ambient track
        if (ambAudio && !ambAudio.paused) {
          fadeAmbientTo(ambAudio, () => 0, true);
        } else {
          cancelAmbientFade();
        }
        const ambientChanged = activeAmbientIdRef.current !== ambTrack.id;
        activeAmbientIdRef.current = ambTrack.id;

        ambientYtPlayerRef.current?.setVolume(effectiveAmbientVolRef.current);
        ambientYtPlayerRef.current?.loadVideo(
          ambTrack.youtubeId,
          ambientChanged ? 0 : -1,
          state.ambientIsPlaying
        );
      } else {
        // Pause YouTube ambient player when ambient is MP3 or cleared
        ambientYtPlayerRef.current?.pause();

        if (ambAudio) {
          if (ambTrack && ambTrack.sourceType === 'mp3') {
            const ambUrl = getTrackStreamUrl(ambTrack.id);
            const ambientChanged = activeAmbientIdRef.current !== ambTrack.id;

            if (ambientChanged) {
              cancelAmbientFade();
              activeAmbientIdRef.current = ambTrack.id;
              ambAudio.src = ambUrl;
              ambAudio.loop = true;
              ambAudio.volume = 0;
            }

            if (state.ambientIsPlaying) {
              if (ambAudio.paused || ambientChanged) {
                ambAudio.volume = 0;
                safePlayAudio(ambAudio);
                fadeAmbientTo(ambAudio, () => effectiveAmbientVolRef.current, false);
              } else if (ambientFadeTimerRef.current === null) {
                ambAudio.volume = effectiveAmbientVolRef.current;
              }
            } else if (!ambAudio.paused) {
              fadeAmbientTo(ambAudio, () => 0, true);
            }
          } else {
            activeAmbientIdRef.current = null;
            if (!ambAudio.paused) {
              fadeAmbientTo(ambAudio, () => 0, true);
            } else {
              cancelAmbientFade();
            }
          }
        }
      }

      // 2. Main Track Playback
      if (!track) {
        cancelMusicCrossfade(true);
        deckA.pause();
        deckB.pause();
        ytPlayerRef.current?.pause();
        activeTrackIdRef.current = null;
        return;
      }

      const trackChanged = activeTrackIdRef.current !== track.id;

      if (track.sourceType === 'youtube' && track.youtubeId) {
        cancelMusicCrossfade(false);
        deckA.pause();
        deckA.playbackRate = 1;
        deckA.volume = 0;
        deckB.pause();
        deckB.playbackRate = 1;
        deckB.volume = 0;

        if (trackChanged) {
          onTrackChangedResetErrors();
        }
        activeTrackIdRef.current = track.id;

        ytPlayerRef.current?.setVolume(targetVol);
        const ytTargetSec =
          trackChanged || allowHostSeek || !isHostRef.current ? expectedPos : -1;
        ytPlayerRef.current?.loadVideo(track.youtubeId, ytTargetSec, state.isPlaying);
        return;
      }

      // Track is MP3: pause YouTube if active
      ytPlayerRef.current?.pause();

      const currentDeck = activeDeckRef.current === 'A' ? deckA : deckB;
      const nextDeck = activeDeckRef.current === 'A' ? deckB : deckA;

      if (trackChanged) {
        const hadPreviousTrack = activeTrackIdRef.current !== null;
        activeTrackIdRef.current = track.id;
        autoAdvanceLockRef.current = null;
        onTrackChangedResetErrors();

        if (fadeTimerRef.current !== null) {
          window.clearInterval(fadeTimerRef.current);
          fadeTimerRef.current = null;
          setIsCrossfading(false);
        }

        const fadeSeconds = forceFadeTransition
          ? Math.max(1.5, state.crossfadeSec)
          : state.crossfadeSec;

        if (hadPreviousTrack && fadeSeconds > 0 && !currentDeck.paused) {
          const outgoingDeck = currentDeck;
          const incomingDeck = nextDeck;

          incomingDeck.pause();
          incomingDeck.playbackRate = 1;
          incomingDeck.volume = 0;
          incomingDeck.src = getTrackStreamUrl(track.id);
          incomingDeck.onloadedmetadata = () => {
            if (expectedPos > 0 && Math.abs(incomingDeck.currentTime - expectedPos) > 1.5) {
              incomingDeck.currentTime = expectedPos;
            }
          };

          activeDeckRef.current = activeDeckRef.current === 'A' ? 'B' : 'A';

          if (state.isPlaying) {
            safePlayAudio(incomingDeck);
          }

          setIsCrossfading(true);
          const steps = 25;
          const stepMs = Math.max(20, (fadeSeconds * 1000) / steps);
          const startOutgoingVol = outgoingDeck.volume;
          let step = 0;

          fadeTimerRef.current = window.setInterval(() => {
            step += 1;
            const progress = Math.min(1, step / steps);
            const liveTarget = effectiveMusicVolRef.current;

            outgoingDeck.volume = Math.max(0, startOutgoingVol * (1 - progress));
            incomingDeck.volume = Math.max(0, Math.min(1, liveTarget * progress));

            if (progress >= 1) {
              if (fadeTimerRef.current !== null) {
                window.clearInterval(fadeTimerRef.current);
                fadeTimerRef.current = null;
              }
              outgoingDeck.pause();
              outgoingDeck.playbackRate = 1;
              outgoingDeck.volume = 0;
              setIsCrossfading(false);
            }
          }, stepMs);
        } else {
          nextDeck.pause();
          nextDeck.playbackRate = 1;
          nextDeck.volume = 0;
          currentDeck.playbackRate = 1;
          currentDeck.src = getTrackStreamUrl(track.id);
          currentDeck.volume = targetVol;
          currentDeck.onloadedmetadata = () => {
            if (expectedPos > 0 && Math.abs(currentDeck.currentTime - expectedPos) > 1.5) {
              currentDeck.currentTime = expectedPos;
            }
          };
          if (state.isPlaying) {
            safePlayAudio(currentDeck);
          } else {
            currentDeck.pause();
          }
        }
      } else {
        if (fadeTimerRef.current === null) {
          currentDeck.volume = targetVol;
        }
        const drift = Math.abs(currentDeck.currentTime - expectedPos);
        const nowMs = Date.now();
        if (
          currentDeck.readyState >= 1 &&
          (allowHostSeek ||
            (!isHostRef.current &&
              drift > 2.5 &&
              nowMs - lastDriftCorrectionRef.current > 4000))
        ) {
          currentDeck.playbackRate = 1;
          currentDeck.currentTime = expectedPos;
          lastDriftCorrectionRef.current = nowMs;
        }
        if (state.isPlaying && currentDeck.paused) {
          safePlayAudio(currentDeck);
        } else if (!state.isPlaying && !currentDeck.paused) {
          currentDeck.pause();
          currentDeck.playbackRate = 1;
        }
      }
    },
    [
      cancelAmbientFade,
      cancelMusicCrossfade,
      computeEffectiveAmbientVolume,
      computeEffectiveMusicVolume,
      fadeAmbientTo,
      getExpectedPositionSec,
      isHostRef,
      listenerUnlockedRef,
      onTrackChangedResetErrors,
      safePlayAudio,
    ]
  );

  // Re-apply volumes whenever localVolume, localAmbientVolume, localMuted, or listenerUnlocked changes
  useEffect(() => {
    if (roomStateRef.current && listenerUnlocked) {
      applyPlaybackStateToEngines(roomStateRef.current, false, false);
    }
  }, [
    localVolume,
    localAmbientVolume,
    useSeparateAmbientVolume,
    localMuted,
    listenerUnlocked,
    roomStateRef,
    applyPlaybackStateToEngines,
  ]);

  // Resync MP3 & YouTube playback when returning to a backgrounded tab
  const handleVisibilityResync = useCallback(() => {
    const state = roomStateRef.current;
    if (!state || !state.isPlaying || !listenerUnlockedRef.current) return;
    const expected = getExpectedPositionSec();
    if (state.currentTrack?.sourceType === 'youtube') {
      const cur = ytPlayerRef.current?.getCurrentTime() || 0;
      const dur = ytPlayerRef.current?.getDuration() || 0;
      if (dur === 0 || expected < dur - 0.5) {
        if (Math.abs(cur - expected) > 1.5) {
          ytPlayerRef.current?.seekTo(expected);
        }
      }
    } else if (state.currentTrack?.sourceType === 'mp3') {
      const activeDeck =
        activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
      if (activeDeck && activeDeck.readyState >= 1) {
        const dur = Number.isFinite(activeDeck.duration) ? activeDeck.duration : 0;
        if (dur === 0 || expected < dur - 0.5) {
          if (Math.abs(activeDeck.currentTime - expected) > 1.5) {
            activeDeck.playbackRate = 1;
            activeDeck.currentTime = expected;
          }
        }
      }
    }
  }, [getExpectedPositionSec, listenerUnlockedRef, roomStateRef]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleVisibilityResync();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [handleVisibilityResync]);

  // Clean up fade intervals on unmount
  useEffect(() => {
    return () => {
      cancelMusicCrossfade(false);
      cancelAmbientFade();
    };
  }, [cancelMusicCrossfade, cancelAmbientFade]);

  const primeDecksOnGesture = useCallback(() => {
    const deckA = deckARef.current;
    const deckB = deckBRef.current;
    const amb = ambientAudioRef.current;
    if (deckA && deckA.paused && !deckA.src) {
      deckA.play().then(() => deckA.pause()).catch(() => {});
    }
    if (deckB && deckB.paused && !deckB.src) {
      deckB.play().then(() => deckB.pause()).catch(() => {});
    }
    if (amb && amb.paused && !amb.src) {
      amb.play().then(() => amb.pause()).catch(() => {});
    }
  }, []);

  const seekLocalImmediately = useCallback(
    (targetSec: number) => {
      const currentTrack = roomStateRef.current?.currentTrack;
      if (currentTrack?.sourceType === 'mp3') {
        const activeDeck =
          activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
        if (activeDeck && activeDeck.readyState >= 1) {
          activeDeck.playbackRate = 1;
          activeDeck.currentTime = targetSec;
        }
      } else if (currentTrack?.sourceType === 'youtube') {
        ytPlayerRef.current?.seekTo(targetSec);
      }
    },
    [roomStateRef]
  );

  return {
    deckARef,
    deckBRef,
    activeDeckRef,
    ambientAudioRef,
    ambientYtPlayerRef,
    ytPlayerRef,
    autoAdvanceLockRef,
    isCrossfading,
    applyPlaybackStateToEngines,
    handleVisibilityResync,
    primeDecksOnGesture,
    seekLocalImmediately,
  };
}

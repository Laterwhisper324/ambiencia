import React, { useEffect, useRef, useState, useCallback, useId } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Play,
  Volume2,
  VolumeX,
  Plus,
  Sparkles,
  Library,
  ListMusic,
  Radio,
  Users,
  Check,
  Lock,
  Unlock,
  CloudRain,
  Sliders,
  Edit3,
  Trash2,
  Headphones,
  Wifi,
  WifiOff,
  RefreshCw,
  Share2,
  X,
  ChevronDown,
  UserCog,
  AlertTriangle,
} from 'lucide-react';
import type {
  ActiveSceneSummary,
  ConnectionStatus,
  MasterProfile,
  Playlist,
  RoomPlaybackState,
  SceneButton,
  Track,
} from './types';
import {
  api,
  ApiError,
  API_BASE_URL,
  getClientId,
  getTrackStreamUrl,
  getStoredHostPassword,
  getStoredHostToken,
  getStoredProfileId,
  setStoredHostPassword,
  setStoredHostToken,
  setStoredProfileId,
  type ServerHealthInfo,
} from './services/api';
import {
  YouTubeEmbedPlayer,
  type YouTubePlayerHandle,
} from './components/YouTubeEmbedPlayer';
import { SceneModal } from './components/SceneModal';
import { LibraryView } from './components/LibraryView';
import { PlaylistEditorView } from './components/PlaylistEditorView';
import { ProfileManagerModal } from './components/ProfileManagerModal';
import { WalrusLogo } from './components/WalrusLogo';
import { InteractiveBackground } from './components/InteractiveBackground';
import { PlayerBar } from './components/PlayerBar';
import { useDialogAccessibility } from './hooks/useDialogAccessibility';

function parseInitialRoute(): { isListenerRoute: boolean; roomCode: string } {
  const path = window.location.pathname;
  const match = path.match(/^\/sala\/([A-Za-z0-9_-]+)/i);
  if (match && match[1]) {
    return { isListenerRoute: true, roomCode: match[1].toUpperCase() };
  }
  const params = new URLSearchParams(window.location.search);
  const salaParam = params.get('sala');
  if (salaParam) {
    return { isListenerRoute: true, roomCode: salaParam.toUpperCase() };
  }
  return { isListenerRoute: false, roomCode: 'AB12CD' };
}

export const App: React.FC = () => {
  const initialRoute = parseInitialRoute();
  const authTitleId = useId();

  // Navigation & role state
  const [viewMode, setViewMode] = useState<'scenes' | 'library' | 'playlist' | 'listener'>(
    initialRoute.isListenerRoute ? 'listener' : 'scenes'
  );
  const [isHost, setIsHost] = useState<boolean>(!initialRoute.isListenerRoute);
  const [roomCode, setRoomCode] = useState<string>(initialRoute.roomCode);
  // Listener always starts locked until an explicit user gesture unlocks audio autoplay
  const [listenerUnlocked, setListenerUnlocked] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);

  // Server cold-start & health info (T2-9)
  const [wakingServer, setWakingServer] = useState<boolean>(false);
  const [healthInfo, setHealthInfo] = useState<ServerHealthInfo | null>(null);
  const serverRespondedRef = useRef<boolean>(false);

  // Catalog & Master Profiles state (only fetched when isHost === true)
  const [profiles, setProfiles] = useState<MasterProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => getStoredProfileId() || 'profile-default'
  );
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [scenes, setScenes] = useState<SceneButton[]>([]);
  const [maxUploadMb, setMaxUploadMb] = useState<number>(50);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(!initialRoute.isListenerRoute);

  // Room & Socket synchronization state
  const [roomState, setRoomState] = useState<RoomPlaybackState | null>(null);
  const [roomNotFoundError, setRoomNotFoundError] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<ConnectionStatus>('disconnected');
  const [listenerCount, setListenerCount] = useState<number>(0);
  const [hostOnline, setHostOnline] = useState<boolean>(!initialRoute.isListenerRoute);
  const [oneWayLatencySec, setOneWayLatencySec] = useState<number>(0);

  // Local Playback UI state (progress position lives inside isolated PlayerBar!)
  const [localVolume, setLocalVolume] = useState<number>(1);
  const [localMuted, setLocalMuted] = useState<boolean>(false);
  const [isCrossfading, setIsCrossfading] = useState<boolean>(false);
  const [ytDurationSec, setYtDurationSec] = useState<number>(0);
  const [ytErrorNotice, setYtErrorNotice] = useState<string | null>(null);

  // Modals & UI helpers
  const [sceneModalOpen, setSceneModalOpen] = useState<boolean>(false);
  const [editingScene, setEditingScene] = useState<SceneButton | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState<string>('');
  const [creatingPlaylist, setCreatingPlaylist] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authStep, setAuthStep] = useState<'password' | 'profile'>('password');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingHostState, setPendingHostState] = useState<RoomPlaybackState | null>(null);
  const [quickProfileName, setQuickProfileName] = useState<string>('');
  const [quickProfileAvatar, setQuickProfileAvatar] = useState<string>('🧙');
  const [creatingQuickProfile, setCreatingQuickProfile] = useState<boolean>(false);
  const [joinCodeInput, setJoinCodeInput] = useState<string>(initialRoute.roomCode);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthStep('password');
    setAuthError(null);
  }, []);

  const authDialogRef = useDialogAccessibility(authModalOpen, closeAuthModal);

  // Audio Engine Refs: Dual Deck (A & B) for MP3 Crossfade + Ambient Loop Deck + YouTube IFrame Bridge
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const activeTrackIdRef = useRef<string | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const autoAdvanceLockRef = useRef<string | null>(null);

  const ambientAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAmbientIdRef = useRef<string | null>(null);
  const ambientFadeTimerRef = useRef<number | null>(null);

  const ytPlayerRef = useRef<YouTubePlayerHandle | null>(null);
  const ytConsecutiveErrorsRef = useRef<number>(0);
  const currentPositionGetterRef = useRef<() => number>(() => 0);

  // Socket & Clock sync refs (T2-4: server clock offset moving average + monotonic stateVersion)
  const socketRef = useRef<Socket | null>(null);
  const oneWayLatencySecRef = useRef<number>(0);
  const clockOffsetMsRef = useRef<number>(0);
  const clockOffsetSamplesRef = useRef<number[]>([]);
  const lastStateVersionRef = useRef<number>(0);
  const reportedYtDurationTrackRef = useRef<string | null>(null);
  const isHostRef = useRef<boolean>(isHost);
  const listenerUnlockedRef = useRef<boolean>(listenerUnlocked);
  const roomStateRef = useRef<RoomPlaybackState | null>(roomState);
  const lastDriftCorrectionRef = useRef<number>(0);

  // Live target volume refs (T2-8: crossfade always tracks latest volume in real time)
  const effectiveMusicVolRef = useRef<number>(0.85);
  const effectiveAmbientVolRef = useRef<number>(0.35);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    listenerUnlockedRef.current = listenerUnlocked;
  }, [listenerUnlocked]);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  const computeEffectiveMusicVolume = useCallback(
    (state: RoomPlaybackState | null): number => {
      if (localMuted) return 0;
      const roomVol = state?.volume ?? 0.85;
      return Math.max(0, Math.min(1, roomVol * localVolume));
    },
    [localMuted, localVolume]
  );

  const computeEffectiveAmbientVolume = useCallback(
    (state: RoomPlaybackState | null): number => {
      if (localMuted) return 0;
      const ambVol = state?.ambientVolume ?? 0.35;
      return Math.max(0, Math.min(1, ambVol * localVolume));
    },
    [localMuted, localVolume]
  );

  // Keep target volume refs synchronized on any volume/mute/roomState change
  useEffect(() => {
    effectiveMusicVolRef.current = computeEffectiveMusicVolume(roomState);
    effectiveAmbientVolRef.current = computeEffectiveAmbientVolume(roomState);
  }, [roomState, computeEffectiveMusicVolume, computeEffectiveAmbientVolume]);

  const lastPacketRef = useRef<{
    basePositionSec: number;
    serverUpdatedAtMs: number;
    receivedPerfMs: number;
    isPlaying: boolean;
    durationSec: number;
  }>({
    basePositionSec: 0,
    serverUpdatedAtMs: Date.now(),
    receivedPerfMs: performance.now(),
    isPlaying: false,
    durationSec: 0,
  });

  const recordClockOffsetSample = useCallback((clientSentAt: number, serverNow: number) => {
    const receivedAt = Date.now();
    const rttMs = Math.max(0, receivedAt - clientSentAt);
    const oneWaySec = rttMs / 2000;
    oneWayLatencySecRef.current = oneWaySec;
    setOneWayLatencySec(oneWaySec);

    const sampleOffsetMs = serverNow - (clientSentAt + rttMs / 2);
    const samples = clockOffsetSamplesRef.current;
    samples.push(sampleOffsetMs);
    if (samples.length > 6) {
      samples.shift();
    }
    const avg = samples.reduce((acc, v) => acc + v, 0) / samples.length;
    clockOffsetMsRef.current = avg;
  }, []);

  // Cold-start detection & server health check (T2-9)
  useEffect(() => {
    let cancelled = false;
    const wakeTimer = window.setTimeout(() => {
      if (!cancelled && !serverRespondedRef.current) {
        setWakingServer(true);
      }
    }, 3000);

    api
      .getHealth()
      .then((info) => {
        if (cancelled) return;
        serverRespondedRef.current = true;
        setWakingServer(false);
        setHealthInfo(info);
        if (info.maxUploadMb) setMaxUploadMb(info.maxUploadMb);
      })
      .catch(() => {
        // Non-fatal; room fetch will clear wakingServer once server answers
      });

    return () => {
      cancelled = true;
      window.clearTimeout(wakeTimer);
    };
  }, []);

  // T2-5: Only download full catalog when authenticated as Host (listeners use activeSceneSummary)
  const refreshCatalog = useCallback(
    async (profileOverride?: string) => {
      if (!isHost) {
        setLoadingCatalog(false);
        return;
      }
      try {
        const profilesRes = await api.getProfiles();
        const fetchedProfiles = profilesRes.profiles || [];
        setProfiles(fetchedProfiles);

        const desiredProfileId = profileOverride || activeProfileId;
        const matchedProfile =
          fetchedProfiles.find((p) => p.id === desiredProfileId) || fetchedProfiles[0];
        const effectiveProfileId = matchedProfile?.id || 'profile-default';

        if (effectiveProfileId && effectiveProfileId !== activeProfileId) {
          setActiveProfileId(effectiveProfileId);
          setStoredProfileId(effectiveProfileId);
        }

        const [tracksRes, playlistsRes, scenesRes] = await Promise.all([
          api.getTracks(),
          api.getPlaylists(effectiveProfileId),
          api.getScenes(effectiveProfileId),
        ]);
        setTracks(tracksRes.tracks);
        setMaxUploadMb(tracksRes.maxUploadMb || 50);
        setPlaylists(playlistsRes.playlists);
        setScenes(scenesRes.scenes);
      } catch (err) {
        console.error('Erro ao carregar catálogo:', err);
      } finally {
        setLoadingCatalog(false);
      }
    },
    [activeProfileId, isHost]
  );

  const handleSelectProfile = useCallback((profileId: string) => {
    setStoredProfileId(profileId);
    setActiveProfileId(profileId);
    setSelectedPlaylistId(null);
  }, []);

  const handleProfilesChanged = useCallback(async (): Promise<MasterProfile[]> => {
    const res = await api.getProfiles();
    setProfiles(res.profiles);
    return res.profiles;
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  // Helper to compute target synchronized playback position in seconds using server clock offset.
  // Respects durationSec === 0 (unknown/live duration: never caps to 0).
  const getExpectedPositionSec = useCallback((): number => {
    const pkt = lastPacketRef.current;
    if (!pkt.isPlaying) {
      return Math.max(0, pkt.basePositionSec);
    }
    const hasClockOffset = clockOffsetSamplesRef.current.length > 0 && pkt.serverUpdatedAtMs > 0;
    const elapsedSec = hasClockOffset
      ? Math.max(0, (Date.now() + clockOffsetMsRef.current - pkt.serverUpdatedAtMs) / 1000)
      : Math.max(0, (performance.now() - pkt.receivedPerfMs) / 1000) + oneWayLatencySecRef.current;

    const rawPos = Math.max(0, pkt.basePositionSec + elapsedSec);
    if (pkt.durationSec > 0) {
      return Math.min(rawPos, Math.max(0, pkt.durationSec - 0.1));
    }
    return rawPos;
  }, []);

  // T2-2: Safe HTMLAudioElement play wrapper that catches NotAllowedError and re-prompts user
  const safePlayAudio = useCallback((el: HTMLAudioElement) => {
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err: unknown) => {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';
        if (errName === 'NotAllowedError') {
          setAutoplayBlocked(true);
          setListenerUnlocked(false);
        }
      });
    }
  }, []);

  // T2-8: Smooth ambient fade helper (cancels any prior ambient fade cleanly)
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
      const stepMs = 40; // ~640ms smooth ambient transition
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

  // Cancel any in-flight music crossfade & silence the non-active deck to prevent audio leaks (T2-8)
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
        inactiveDeck.volume = 0;
      }
    }
  }, []);

  // Apply room state to Dual-Deck MP3 Engine, YouTube IFrame Player, and Ambient Loop Deck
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

      // 1. Ambient Sound Layer Synchronization with Smooth Fade (T2-8)
      const ambAudio = ambientAudioRef.current;
      if (ambAudio) {
        if (state.ambientTrack && state.ambientTrack.sourceType === 'mp3') {
          const ambUrl = getTrackStreamUrl(state.ambientTrack.id);
          const ambientChanged = activeAmbientIdRef.current !== state.ambientTrack.id;

          if (ambientChanged) {
            cancelAmbientFade();
            activeAmbientIdRef.current = state.ambientTrack.id;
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

      // 2. Main Track Playback (MP3 Dual-Deck with Crossfade vs YouTube IFrame API)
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
        deckA.volume = 0;
        deckB.pause();
        deckB.volume = 0;

        if (trackChanged) {
          ytConsecutiveErrorsRef.current = 0;
          setYtErrorNotice(null);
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
        setYtErrorNotice(null);

        // Always terminate any prior crossfade before starting a new transition (T2-8: no leak on rapid scene switches)
        if (fadeTimerRef.current !== null) {
          window.clearInterval(fadeTimerRef.current);
          fadeTimerRef.current = null;
          setIsCrossfading(false);
        }

        const fadeSeconds = forceFadeTransition
          ? Math.max(1.5, state.crossfadeSec)
          : state.crossfadeSec;

        if (hadPreviousTrack && fadeSeconds > 0 && !currentDeck.paused) {
          // Crossfade from currentDeck -> nextDeck using live effectiveMusicVolRef
          const outgoingDeck = currentDeck;
          const incomingDeck = nextDeck;

          // Ensure incoming deck starts clean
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
              outgoingDeck.volume = 0;
              setIsCrossfading(false);
            }
          }, stepMs);
        } else {
          // Direct switch on currentDeck; guarantee inactive deck is completely silenced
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
        // Same MP3 track: update volume (when not crossfading), play/pause, and seek on explicit host seek or listener drift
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
          currentDeck.currentTime = expectedPos;
          lastDriftCorrectionRef.current = nowMs;
        }
        if (state.isPlaying && currentDeck.paused) {
          safePlayAudio(currentDeck);
        } else if (!state.isPlaying && !currentDeck.paused) {
          currentDeck.pause();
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
      safePlayAudio,
    ]
  );

  // Clean up audio fade intervals on unmount
  useEffect(() => {
    return () => {
      cancelMusicCrossfade(false);
      cancelAmbientFade();
    };
  }, [cancelMusicCrossfade, cancelAmbientFade]);

  // Unified handler to ingest RoomPlaybackState from either Socket.IO or HTTP REST
  // Discards stale/out-of-order packets using monotonic stateVersion (T2-4)
  const applyIncomingRoomState = useCallback(
    (incoming: RoomPlaybackState, allowHostSeek = false) => {
      serverRespondedRef.current = true;
      setWakingServer(false);
      setRoomNotFoundError(null);

      if (
        typeof incoming.stateVersion === 'number' &&
        incoming.stateVersion > 0 &&
        incoming.stateVersion < lastStateVersionRef.current
      ) {
        return;
      }
      if (typeof incoming.stateVersion === 'number' && incoming.stateVersion > 0) {
        lastStateVersionRef.current = incoming.stateVersion;
      }

      const dur = incoming.currentTrack?.durationSec ?? 0;
      lastPacketRef.current = {
        basePositionSec: incoming.positionSec,
        serverUpdatedAtMs: incoming.updatedAt || incoming.serverNow || Date.now(),
        receivedPerfMs: performance.now(),
        isPlaying: incoming.isPlaying,
        durationSec: dur > 0 ? dur : 0,
      };
      setRoomState((prev) => {
        const sceneChanged = prev?.activeSceneId !== incoming.activeSceneId;
        window.setTimeout(() => {
          applyPlaybackStateToEngines(incoming, sceneChanged, allowHostSeek);
        }, 0);
        return incoming;
      });
      setListenerCount(incoming.listenerCount ?? 0);
      if (typeof incoming.hostOnline === 'boolean') {
        setHostOnline(incoming.hostOnline);
      }
    },
    [applyPlaybackStateToEngines]
  );

  // Send host command via Socket.IO when connected, or via HTTP REST fallback
  const sendHostCommand = useCallback(
    (
      action:
        | 'play'
        | 'pause'
        | 'seek'
        | 'set_track'
        | 'set_playlist'
        | 'trigger_scene'
        | 'next'
        | 'prev'
        | 'set_volume'
        | 'set_shuffle'
        | 'set_repeat'
        | 'set_crossfade'
        | 'set_ambient'
        | 'sync_heartbeat',
      extra: Record<string, unknown> = {}
    ) => {
      const isExplicitSeek = action === 'seek';

      if (isExplicitSeek && typeof extra.positionSec === 'number') {
        const targetSec = Math.max(0, extra.positionSec);
        lastPacketRef.current = {
          basePositionSec: targetSec,
          serverUpdatedAtMs: Date.now() + clockOffsetMsRef.current,
          receivedPerfMs: performance.now(),
          isPlaying: roomStateRef.current?.isPlaying ?? false,
          durationSec: roomStateRef.current?.currentTrack?.durationSec || 0,
        };
        const currentTrack = roomStateRef.current?.currentTrack;
        if (currentTrack?.sourceType === 'mp3') {
          const activeDeck =
            activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
          if (activeDeck && activeDeck.readyState >= 1) {
            activeDeck.currentTime = targetSec;
          }
        } else if (currentTrack?.sourceType === 'youtube') {
          ytPlayerRef.current?.seekTo(targetSec);
        }
      }

      if (socketRef.current?.connected) {
        socketRef.current.emit('host:command', {
          code: roomCode,
          password: getStoredHostPassword(),
          hostToken: getStoredHostToken(),
          action,
          ...extra,
        });
        return;
      }

      api
        .sendRoomCommand(roomCode, { action, ...extra })
        .then((res) => {
          if (res.ok && res.state) {
            setConnStatus('connected');
            if (action !== 'sync_heartbeat') {
              applyIncomingRoomState(res.state, isExplicitSeek);
            }
          }
        })
        .catch((err) => {
          console.error('Erro ao enviar comando para a sala:', err);
        });
    },
    [roomCode, applyIncomingRoomState]
  );

  // Connect Socket.IO to backend + HTTP REST synchronization fallback
  useEffect(() => {
    let isDisposed = false;
    let initialAuthChecked = false;
    lastStateVersionRef.current = 0;
    setRoomNotFoundError(null);

    const syncViaHttp = async () => {
      const startedAt = Date.now();
      try {
        const res = await api.getRoom(roomCode);
        if (isDisposed || !res.state) return;

        serverRespondedRef.current = true;
        setWakingServer(false);
        setRoomNotFoundError(null);

        if (res.state.serverNow) {
          recordClockOffsetSample(startedAt, res.state.serverNow);
        } else {
          const rttMs = Math.max(0, Date.now() - startedAt);
          oneWayLatencySecRef.current = rttMs / 2000;
          setOneWayLatencySec(rttMs / 2000);
        }
        setConnStatus('connected');

        if (res.hostToken) {
          setStoredHostToken(res.hostToken);
        }

        const wasInitial = !initialAuthChecked;
        if (wasInitial) {
          initialAuthChecked = true;
          if (!res.isHost) {
            setIsHost(false);
            setViewMode('listener');
            setListenerUnlocked(false);
            if (!initialRoute.isListenerRoute) {
              setAuthModalOpen(true);
            }
          } else if (!initialRoute.isListenerRoute) {
            setIsHost(true);
            setHostOnline(true);
          }
        }

        if (!wasInitial && isHostRef.current && roomStateRef.current) {
          setListenerCount(res.state.listenerCount ?? 0);
          if (typeof res.state.hostOnline === 'boolean') {
            setHostOnline(res.state.hostOnline);
          }
          return;
        }

        applyIncomingRoomState(res.state, false);
      } catch (err) {
        if (isDisposed) return;
        serverRespondedRef.current = true;
        setWakingServer(false);
        if (err instanceof ApiError && err.notFound) {
          setConnStatus('connected');
          setRoomState(null);
          setRoomNotFoundError(
            err.message || `Sala "${roomCode}" não encontrada. Verifique o código com o mestre.`
          );
          return;
        }
        if (!socketRef.current?.connected) {
          setConnStatus('reconnecting');
        }
      }
    };

    syncViaHttp();

    const httpSyncInterval = window.setInterval(() => {
      if (!socketRef.current?.connected) {
        syncViaHttp();
      }
    }, 1500);

    const isVercelDeployment =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.vercel.app') &&
      !API_BASE_URL;

    if (isVercelDeployment) {
      socketRef.current = null;
      return () => {
        isDisposed = true;
        window.clearInterval(httpSyncInterval);
      };
    }

    const socket = io(API_BASE_URL || undefined, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });
    socketRef.current = socket;

    const joinCurrentRoom = () => {
      socket.emit(
        'room:join',
        {
          code: roomCode,
          clientId: getClientId(),
          password: getStoredHostPassword(),
          hostToken: getStoredHostToken(),
        },
        (res: {
          ok: boolean;
          state?: RoomPlaybackState;
          isHost?: boolean;
          hostToken?: string;
          notFound?: boolean;
          error?: string;
        }) => {
          if (res?.notFound) {
            setRoomState(null);
            setRoomNotFoundError(
              res.error || `Sala "${roomCode}" não encontrada. Verifique o código com o mestre.`
            );
            return;
          }
          if (res?.ok && res.state) {
            setRoomNotFoundError(null);
            if (res.hostToken) setStoredHostToken(res.hostToken);
            if (!res.isHost) {
              setIsHost(false);
              setViewMode('listener');
              if (!initialRoute.isListenerRoute) {
                setAuthModalOpen(true);
              }
            } else if (!initialRoute.isListenerRoute) {
              setIsHost(true);
              setHostOnline(true);
            }
            applyIncomingRoomState(res.state, false);
          }
        }
      );
    };

    socket.on('connect', () => {
      serverRespondedRef.current = true;
      setWakingServer(false);
      setConnStatus('connected');
      joinCurrentRoom();
      socket.emit('clock:ping', { clientSentAt: Date.now() });
    });

    socket.on('clock:pong', (payload: { clientSentAt: number; serverNow: number }) => {
      recordClockOffsetSample(payload.clientSentAt, payload.serverNow);
    });

    socket.on(
      'room:listeners',
      (payload: { code: string; listenerCount: number; hostOnline?: boolean }) => {
        if (payload.code === roomCode) {
          setListenerCount(payload.listenerCount);
          if (typeof payload.hostOnline === 'boolean') {
            setHostOnline(payload.hostOnline);
          }
        }
      }
    );

    socket.on('room:state', (incoming: RoomPlaybackState) => {
      applyIncomingRoomState(incoming, false);
    });

    const pingInterval = window.setInterval(() => {
      if (socket.connected) {
        socket.emit('clock:ping', { clientSentAt: Date.now() });
      }
    }, 10000);

    return () => {
      isDisposed = true;
      window.clearInterval(httpSyncInterval);
      window.clearInterval(pingInterval);
      socket.disconnect();
    };
  }, [roomCode, applyIncomingRoomState, recordClockOffsetSample]);

  // Re-apply volumes whenever localVolume, localMuted, or listenerUnlocked changes
  useEffect(() => {
    if (roomStateRef.current && listenerUnlocked) {
      applyPlaybackStateToEngines(roomStateRef.current, false, false);
    }
  }, [localVolume, localMuted, listenerUnlocked, applyPlaybackStateToEngines]);

  // T2-3: Resync MP3 & YouTube playback whenever the user returns to a backgrounded tab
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
            activeDeck.currentTime = expected;
          }
        }
      }
    }
  }, [getExpectedPositionSec]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleVisibilityResync();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [handleVisibilityResync]);

  // Host periodic sync heartbeat every 5s while playing (reports YouTube durationSec so server can arm auto-advance)
  useEffect(() => {
    if (!isHost || !roomState?.isPlaying) return;
    const hb = window.setInterval(() => {
      const activeDeck =
        activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
      if (roomState.currentTrack?.sourceType === 'mp3' && activeDeck && !activeDeck.paused) {
        const dur =
          Number.isFinite(activeDeck.duration) && activeDeck.duration > 0
            ? Math.round(activeDeck.duration)
            : undefined;
        sendHostCommand('sync_heartbeat', {
          positionSec: activeDeck.currentTime,
          ...(dur ? { durationSec: dur } : {}),
        });
      } else if (roomState.currentTrack?.sourceType === 'youtube' && ytPlayerRef.current) {
        const ytDur = ytPlayerRef.current.getDuration();
        sendHostCommand('sync_heartbeat', {
          positionSec: ytPlayerRef.current.getCurrentTime(),
          ...(ytDur > 0 ? { durationSec: Math.round(ytDur) } : {}),
        });
      }
    }, 5000);
    return () => window.clearInterval(hb);
  }, [isHost, roomState?.isPlaying, roomState?.currentTrack, sendHostCommand]);

  // Unlock browser autoplay ("Entrar e ouvir" / "Clique para ativar o som")
  const handleUnlockListenerAudio = useCallback(() => {
    listenerUnlockedRef.current = true;
    setListenerUnlocked(true);
    setAutoplayBlocked(false);

    const deckA = deckARef.current;
    const deckB = deckBRef.current;
    const amb = ambientAudioRef.current;

    // Prime empty audio elements only when they don't already hold a playing track
    if (deckA && deckA.paused && !deckA.src) {
      deckA.play().then(() => deckA.pause()).catch(() => {});
    }
    if (deckB && deckB.paused && !deckB.src) {
      deckB.play().then(() => deckB.pause()).catch(() => {});
    }
    if (amb && amb.paused && !amb.src) {
      amb.play().then(() => amb.pause()).catch(() => {});
    }

    if (roomStateRef.current) {
      applyPlaybackStateToEngines(roomStateRef.current, false, false);
    }
  }, [applyPlaybackStateToEngines]);

  const ensureHostAudioUnlocked = useCallback(() => {
    if (!listenerUnlockedRef.current) {
      listenerUnlockedRef.current = true;
      setListenerUnlocked(true);
      setAutoplayBlocked(false);
    }
  }, []);

  // T2-7: Host keyboard shortcuts — 1..9 trigger scenes, Space toggles Play/Pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isHost) return;
      if (sceneModalOpen || profileModalOpen || authModalOpen) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      // Space toggles Play/Pause unless focus is already on a button or link
      if (e.code === 'Space' || e.key === ' ') {
        if (tag === 'button' || tag === 'a') return;
        e.preventDefault();
        ensureHostAudioUnlocked();
        const pos = currentPositionGetterRef.current();
        if (roomStateRef.current?.isPlaying) {
          sendHostCommand('pause', { positionSec: pos });
        } else {
          sendHostCommand('play', { positionSec: pos });
        }
        return;
      }

      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9) {
        const matchScene =
          scenes.find((s) => s.shortcutKey === num) || scenes[num - 1];
        if (matchScene) {
          e.preventDefault();
          ensureHostAudioUnlocked();
          sendHostCommand('trigger_scene', { sceneId: matchScene.id });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isHost,
    scenes,
    sceneModalOpen,
    profileModalOpen,
    authModalOpen,
    ensureHostAudioUnlocked,
    sendHostCommand,
  ]);

  // T2-3: Handle YouTube IFrame errors (100/101/150) with notice + auto-skip for Host
  const handleYouTubeError = useCallback(
    (code: number, message: string) => {
      const currentTitle = roomStateRef.current?.currentTrack?.title || 'Faixa do YouTube';
      const isEmbedBlockedOrMissing = code === 100 || code === 101 || code === 150;

      if (isHostRef.current && isEmbedBlockedOrMissing) {
        ytConsecutiveErrorsRef.current += 1;
        const canAutoSkip =
          (roomStateRef.current?.queue.length ?? 0) > 1 &&
          ytConsecutiveErrorsRef.current <= 3;

        setYtErrorNotice(
          canAutoSkip
            ? `Não foi possível reproduzir "${currentTitle}": ${message} Pulando automaticamente para a próxima faixa.`
            : `Não foi possível reproduzir "${currentTitle}": ${message}`
        );

        if (canAutoSkip) {
          window.setTimeout(() => {
            sendHostCommand('next', { positionSec: 0 });
          }, 900);
        }
      } else {
        setYtErrorNotice(`Aviso no player do YouTube ("${currentTitle}"): ${message}`);
      }
    },
    [sendHostCommand]
  );

  // Copy shareable listener room URL
  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/sala/${roomCode}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Create a brand new room with short code
  const handleCreateNewRoom = async () => {
    try {
      const { state, hostToken } = await api.createRoom();
      setStoredHostToken(hostToken);
      setRoomCode(state.code);
      setJoinCodeInput(state.code);
      setIsHost(true);
      window.history.pushState({}, '', `/`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao criar sala.');
    }
  };

  // Create new playlist from sidebar (scoped to active Master Profile)
  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    try {
      const { playlist } = await api.createPlaylist({
        name: newPlaylistName.trim(),
        profileId: activeProfileId,
      });
      setNewPlaylistName('');
      setCreatingPlaylist(false);
      await refreshCatalog();
      setSelectedPlaylistId(playlist.id);
      setViewMode('playlist');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao criar playlist.');
    }
  };

  // Step 1: Verify universal master password, then let GM choose or create their profile
  const handleHostLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await api.verifyHostAuth(passwordInput, roomCode);
      if (res.valid) {
        setStoredHostPassword(passwordInput);
        if (res.hostToken) setStoredHostToken(res.hostToken);
        setPasswordInput('');
        setPendingHostState(res.state || null);
        try {
          const profRes = await api.getProfiles();
          setProfiles(profRes.profiles);
        } catch {
          // Ignore and continue with currently loaded profiles
        }
        setAuthStep('profile');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Senha inválida.');
    }
  };

  // Step 2: Finish Host login using the selected Master Profile
  const handleCompleteHostProfileSelection = (profileId: string) => {
    setStoredProfileId(profileId);
    setActiveProfileId(profileId);
    setSelectedPlaylistId(null);
    setIsHost(true);
    setHostOnline(true);
    listenerUnlockedRef.current = true;
    setListenerUnlocked(true);
    setAutoplayBlocked(false);
    setConnStatus('connected');
    setAuthModalOpen(false);
    setAuthStep('password');
    if (pendingHostState) {
      applyIncomingRoomState(pendingHostState);
      setPendingHostState(null);
    }
    if (viewMode === 'listener') setViewMode('scenes');
  };

  const handleQuickCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickProfileName.trim()) return;
    setCreatingQuickProfile(true);
    setAuthError(null);
    try {
      const { profile } = await api.createProfile({
        name: quickProfileName.trim(),
        avatar: quickProfileAvatar,
        color: '#cc001e',
      });
      setQuickProfileName('');
      await handleProfilesChanged();
      handleCompleteHostProfileSelection(profile.id);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao criar perfil de mestre.');
    } finally {
      setCreatingQuickProfile(false);
    }
  };

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;

  // Prefer server-provided activeSceneSummary (so listeners never need full catalog) with fallback to local scenes
  const activeScene: ActiveSceneSummary | null =
    roomState?.activeSceneSummary ??
    scenes.find((s) => s.id === roomState?.activeSceneId) ??
    null;

  const activePlaylist =
    playlists.find((p) => p.id === (selectedPlaylistId || roomState?.activePlaylistId)) ||
    playlists[0] ||
    null;

  const isListenerView = !isHost || viewMode === 'listener';
  const sceneAccentColor = activeScene?.color || '#cc001e';

  return (
    <div className="h-screen flex flex-col bg-bg-base text-ink-primary font-sans relative overflow-hidden">
      {/* Pointer-reactive dotted background (CSS vars + rAF only on pointer:fine & no reduced-motion) */}
      <InteractiveBackground />

      {/* Hidden Dual-Deck HTML5 Audio Elements + Ambient Loop Element */}
      <audio
        ref={deckARef}
        preload="auto"
        onEnded={() => {
          if (isHost && activeDeckRef.current === 'A') {
            sendHostCommand('next', { positionSec: 0 });
          }
        }}
      />
      <audio
        ref={deckBRef}
        preload="auto"
        onEnded={() => {
          if (isHost && activeDeckRef.current === 'B') {
            sendHostCommand('next', { positionSec: 0 });
          }
        }}
      />
      <audio ref={ambientAudioRef} preload="auto" loop />

      {/* YouTube IFrame Player (>=200x200px docked mini-player when active & unlocked; hidden before unlock) */}
      <YouTubeEmbedPlayer
        ref={ytPlayerRef}
        active={roomState?.currentTrack?.sourceType === 'youtube'}
        unlocked={listenerUnlocked}
        onEnded={() => {
          if (isHost) sendHostCommand('next', { positionSec: 0 });
        }}
        onDurationChange={(d) => {
          setYtDurationSec(d);
          if (d > 0) {
            lastPacketRef.current.durationSec = d;
            const currentId = roomStateRef.current?.currentTrack?.id || null;
            if (isHostRef.current && currentId && reportedYtDurationTrackRef.current !== currentId) {
              reportedYtDurationTrackRef.current = currentId;
              sendHostCommand('sync_heartbeat', {
                positionSec: ytPlayerRef.current?.getCurrentTime() || 0,
                durationSec: Math.round(d),
              });
            }
          }
        }}
        onError={handleYouTubeError}
        onVisibilityResync={handleVisibilityResync}
        onAutoplayBlocked={() => {
          if (!isHostRef.current) {
            setAutoplayBlocked(true);
            setListenerUnlocked(false);
          }
        }}
      />

      {/* Top Navigation & Live Room Bar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-base/95 backdrop-blur-md px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          {/* Brand Button */}
          <button
            type="button"
            onClick={() => setViewMode(isHost ? 'scenes' : 'listener')}
            className="flex items-center gap-3 text-left group rounded-lg pr-2"
            aria-label="Ir para a tela principal do Ambiência"
          >
            <span className="taste-btn group-hover:scale-105 flex items-center justify-center">
              <WalrusLogo size={36} />
            </span>
            <span>
              <span className="block font-display text-lg font-bold tracking-tight text-ink-primary leading-none">
                Ambiência
              </span>
              <span className="block text-[11px] text-ink-secondary mt-0.5 leading-none">
                Mesa sonora sincronizada
              </span>
            </span>
          </button>

          {/* Center View Switcher Tabs */}
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-1 rounded-lg bg-bg-surface p-1 border border-border-default"
          >
            {isHost && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('scenes')}
                  aria-current={viewMode === 'scenes' ? 'page' : undefined}
                  className={`taste-btn flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    viewMode === 'scenes'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cenas</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('playlist')}
                  aria-current={viewMode === 'playlist' ? 'page' : undefined}
                  className={`taste-btn flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    viewMode === 'playlist'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Playlists</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('library')}
                  aria-current={viewMode === 'library' ? 'page' : undefined}
                  className={`taste-btn flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    viewMode === 'library'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <Library className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Biblioteca</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setViewMode('listener')}
              aria-current={viewMode === 'listener' ? 'page' : undefined}
              className={`taste-btn flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                viewMode === 'listener'
                  ? 'bg-ink-primary text-bg-base shadow-sm'
                  : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
              }`}
            >
              <Headphones
                className={`w-3.5 h-3.5 ${
                  viewMode === 'listener' ? 'text-accent' : 'text-accent-text'
                }`}
                aria-hidden="true"
              />
              <span>Modo ouvinte</span>
            </button>
          </nav>

          {/* Right Room Sync & Host Controls */}
          <div className="flex items-center gap-2">
            {/* Connection Status Pill */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border ${
                connStatus === 'connected'
                  ? 'border-status-ok/30 bg-status-ok/10 text-emerald-300'
                  : connStatus === 'reconnecting'
                  ? 'border-status-warn/30 bg-status-warn/10 text-amber-300'
                  : 'border-accent/35 bg-accent/10 text-accent-text'
              }`}
            >
              {connStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
              ) : connStatus === 'reconnecting' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {connStatus === 'connected'
                  ? 'Sincronizado'
                  : connStatus === 'reconnecting'
                  ? 'Reconectando...'
                  : 'Desconectado'}
              </span>
            </div>

            {/* Listener Count Pill */}
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-bg-surface px-3 py-1 text-xs text-ink-primary"
              title="Ouvintes conectados nesta sala em tempo real"
            >
              <Users className="w-3.5 h-3.5 text-accent-text" aria-hidden="true" />
              <span className="font-mono font-bold tabular-nums">{listenerCount}</span>
              <span className="text-ink-secondary">
                {listenerCount === 1 ? 'ouvinte' : 'ouvintes'}
              </span>
            </div>

            {/* Room Code & Share Link */}
            <div className="flex items-center rounded-lg border border-border-default bg-bg-surface overflow-hidden">
              <span className="px-3 py-1 text-xs font-mono font-bold text-accent-text tracking-wider">
                /sala/{roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="taste-btn border-l border-border-default px-3 py-1 text-xs text-ink-primary hover:bg-accent hover:text-white flex items-center gap-1.5"
                title="Copiar link para ouvintes"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-status-ok" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-accent-text" aria-hidden="true" />
                    <span>Compartilhar</span>
                  </>
                )}
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={handleCreateNewRoom}
                className="taste-btn rounded-lg border border-border-default bg-bg-surface hover:bg-bg-hover px-3 py-1 text-xs text-ink-secondary hover:text-ink-primary"
                title="Gerar nova sala com código curto"
              >
                + Nova sala
              </button>
            )}

            {/* Master Profile Switcher */}
            {isHost && activeProfile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface hover:border-accent hover:bg-bg-elevated px-2.5 py-1 text-xs font-semibold text-ink-primary"
                title={`Perfil ativo: ${activeProfile.name} (clique para trocar ou criar perfis de mestre)`}
              >
                <span className="text-sm leading-none" aria-hidden="true">
                  {activeProfile.avatar}
                </span>
                <span className="max-w-[120px] truncate">{activeProfile.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
              </button>
            )}

            {/* Host Mode Toggle */}
            <button
              type="button"
              onClick={() => {
                if (isHost) {
                  setIsHost(false);
                  setViewMode('listener');
                } else {
                  setAuthStep('password');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }
              }}
              className={`taste-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold border ${
                isHost
                  ? 'border-accent bg-accent/15 text-white shadow-brand-glow-sm'
                  : 'border-border-default bg-bg-surface text-ink-secondary hover:text-ink-primary hover:border-border-strong'
              }`}
              title={
                isHost
                  ? 'Modo Anfitrião ativo (clique para simular visão de Ouvinte)'
                  : 'Autenticar como Anfitrião (Mestre)'
              }
            >
              {isHost ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-accent-text" aria-hidden="true" />
                  <span>Anfitrião ativo</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
                  <span>Painel do mestre</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Cold-start notice after 3s without server answer (T2-9) */}
      {wakingServer && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-20 border-b border-status-warn/35 bg-status-warn/10 px-6 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-2.5"
        >
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-status-warn shrink-0" aria-hidden="true" />
          <span>
            Acordando servidor gratuito… Isso pode levar alguns segundos na primeira conexão.
          </span>
        </div>
      )}

      {/* YouTube playback error notice (T2-3) */}
      {ytErrorNotice && (
        <div
          role="alert"
          className="relative z-20 border-b border-accent/40 bg-accent/15 px-6 py-2.5 text-xs text-ink-primary flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-accent-text shrink-0" aria-hidden="true" />
            <span>{ytErrorNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setYtErrorNotice(null)}
            aria-label="Dispensar aviso do YouTube"
            className="taste-btn p-1 rounded text-ink-secondary hover:text-ink-primary"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Middle Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative z-10">
        {/* Left Docked Sidebar (Host Desktop) */}
        {isHost && (
          <aside className="w-72 xl:w-80 bg-bg-base border-r border-border-subtle p-4 pb-32 overflow-y-auto space-y-6 shrink-0 h-full">
            {/* Active Master Profile Card in Sidebar */}
            {activeProfile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="taste-card w-full text-left rounded-xl border border-border-default bg-bg-surface hover:border-accent/70 p-3 flex items-center justify-between gap-2.5"
                title="Trocar ou gerenciar perfis de mestre"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 border"
                    style={{
                      backgroundColor: `${activeProfile.color || '#cc001e'}1a`,
                      borderColor: `${activeProfile.color || '#cc001e'}55`,
                    }}
                    aria-hidden="true"
                  >
                    {activeProfile.avatar}
                  </span>
                  <span className="min-w-0 block">
                    <span className="block text-[11px] text-accent-text font-semibold">
                      Perfil do mestre
                    </span>
                    <span className="block text-xs font-bold text-ink-primary truncate">
                      {activeProfile.name}
                    </span>
                  </span>
                </span>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-bg-elevated border border-border-default text-ink-secondary shrink-0">
                  Trocar
                </span>
              </button>
            )}

            {/* Playlists Section */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-bold text-ink-secondary flex items-center gap-1.5">
                  <ListMusic className="w-4 h-4 text-accent-text" aria-hidden="true" />
                  <span>Playlists ({playlists.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setCreatingPlaylist(!creatingPlaylist)}
                  className="taste-btn rounded-md bg-accent/15 border border-accent/35 px-2.5 py-1 text-xs font-semibold text-accent-text hover:bg-accent hover:text-white flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Nova
                </button>
              </div>

              {creatingPlaylist && (
                <form onSubmit={handleCreatePlaylist} className="mb-3 flex gap-1.5">
                  <input
                    type="text"
                    aria-label="Nome da nova playlist"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="Nome da playlist..."
                    className="flex-1 rounded-md border border-border-default bg-bg-surface px-3 py-1.5 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="taste-btn rounded-md bg-accent hover:bg-accent-hover px-3 py-1.5 text-xs font-bold text-white shadow-brand-glow-sm"
                  >
                    Criar
                  </button>
                </form>
              )}

              <div className="space-y-1.5">
                {playlists.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border-default bg-bg-surface/60 px-3 py-4 text-center">
                    <p className="text-xs text-ink-secondary">
                      Nenhuma playlist neste perfil ainda.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCreatingPlaylist(true)}
                      className="mt-2 text-xs font-semibold text-accent-text hover:underline"
                    >
                      + Criar primeira playlist
                    </button>
                  </div>
                )}
                {playlists.map((pl) => {
                  const isPlayingPl = roomState?.activePlaylistId === pl.id;
                  const isSelected =
                    viewMode === 'playlist' && activePlaylist?.id === pl.id;

                  return (
                    <div
                      key={pl.id}
                      className={`taste-card rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-accent bg-accent/15 text-white shadow-brand-glow-sm'
                          : isPlayingPl
                          ? 'border-accent/50 bg-bg-surface text-ink-primary'
                          : 'border-border-subtle bg-bg-surface hover:bg-bg-elevated text-ink-primary'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlaylistId(pl.id);
                          setViewMode('playlist');
                        }}
                        className="min-w-0 flex-1 text-left rounded"
                      >
                        <span className="block text-xs font-bold truncate text-ink-primary">
                          {pl.name}
                        </span>
                        <span className="block text-[11px] font-mono tabular-nums text-ink-secondary mt-0.5">
                          {pl.tracks.length} {pl.tracks.length === 1 ? 'faixa' : 'faixas'}
                          {isPlayingPl ? ' · em execução' : ''}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          ensureHostAudioUnlocked();
                          sendHostCommand('set_playlist', { playlistId: pl.id });
                        }}
                        aria-label={`Tocar playlist ${pl.name} na sala`}
                        className="taste-btn w-7 h-7 rounded-md bg-bg-hover hover:bg-accent hover:text-white flex items-center justify-center text-ink-secondary shrink-0"
                        title="Tocar esta playlist na sala"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Ambient Sound Layer Mixer */}
            <div className="taste-card rounded-xl border border-border-default bg-bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sidebar-ambient-select"
                  className="text-xs font-bold text-accent-text flex items-center gap-1.5"
                >
                  <CloudRain className="w-4 h-4 text-accent-text" aria-hidden="true" />
                  Camada ambiente (loop)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    ensureHostAudioUnlocked();
                    sendHostCommand('set_ambient', {
                      ambientIsPlaying: !roomState?.ambientIsPlaying,
                    });
                  }}
                  disabled={!roomState?.ambientTrack}
                  aria-pressed={Boolean(roomState?.ambientIsPlaying)}
                  className={`taste-btn px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    roomState?.ambientIsPlaying
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'bg-bg-hover text-ink-secondary hover:text-white disabled:opacity-40'
                  }`}
                >
                  {roomState?.ambientIsPlaying ? 'Ativo' : 'Pausa'}
                </button>
              </div>

              <select
                id="sidebar-ambient-select"
                value={roomState?.ambientTrack?.id || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  ensureHostAudioUnlocked();
                  sendHostCommand('set_ambient', {
                    ambientTrackId: val || null,
                    ambientIsPlaying: Boolean(val),
                  });
                }}
                className="w-full rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary focus:border-accent"
              >
                <option value="">-- Nenhum som ambiente --</option>
                {tracks
                  .filter((t) => t.sourceType === 'mp3')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.isAmbient ? '[Ambiente] ' : '[Áudio] '}
                      {t.title}
                    </option>
                  ))}
              </select>

              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <label htmlFor="sidebar-ambient-vol">Volume ambiente</label>
                  <span className="font-mono tabular-nums text-ink-primary">
                    {Math.round((roomState?.ambientVolume ?? 0.35) * 100)}%
                  </span>
                </div>
                <input
                  id="sidebar-ambient-vol"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={roomState?.ambientVolume ?? 0.35}
                  onChange={(e) =>
                    sendHostCommand('set_ambient', {
                      ambientVolume: parseFloat(e.target.value),
                    })
                  }
                  className="w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Crossfade Configuration Card */}
            <div className="taste-card rounded-xl border border-border-default bg-bg-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sidebar-crossfade-range"
                  className="text-xs font-bold text-accent-text flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                  Crossfade MP3
                </label>
                <span className="text-xs font-mono tabular-nums font-bold text-ink-primary">
                  {roomState?.crossfadeSec ?? 3}s
                </span>
              </div>
              <input
                id="sidebar-crossfade-range"
                type="range"
                min={0}
                max={10}
                step={1}
                value={roomState?.crossfadeSec ?? 3}
                onChange={(e) =>
                  sendHostCommand('set_crossfade', {
                    crossfadeSec: parseInt(e.target.value, 10),
                  })
                }
                className="w-full cursor-pointer"
              />
              <p className="text-xs text-ink-secondary leading-relaxed">
                Transição contínua com fade out e fade in entre faixas e cenas.
              </p>
            </div>
          </aside>
        )}

        {/* Central Workspace */}
        <main className="flex-1 overflow-y-auto p-8 max-w-6xl mx-auto w-full pb-32">
          {loadingCatalog && isHost ? (
            <div className="flex flex-col items-center justify-center py-24 text-ink-secondary gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-accent-text" aria-hidden="true" />
              <p className="text-sm font-semibold text-ink-primary">
                {wakingServer
                  ? 'Acordando servidor gratuito…'
                  : 'Carregando estúdio Ambiência...'}
              </p>
            </div>
          ) : viewMode === 'scenes' && isHost ? (
            /* ==================== SCENE PAD VIEW ==================== */
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary flex items-center gap-3">
                    <span>Painel de Cenas</span>
                    {isCrossfading && (
                      <span className="text-xs font-mono rounded-full bg-accent/20 border border-accent/40 text-ink-primary px-3 py-0.5">
                        Crossfade ativo
                      </span>
                    )}
                  </h1>
                  <p className="text-xs text-ink-secondary mt-1">
                    Dispare cenas no clique ou pelas teclas{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
                      1
                    </kbd>{' '}
                    a{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
                      9
                    </kbd>
                    , e use{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
                      Espaço
                    </kbd>{' '}
                    para pausar ou retomar.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingScene(null);
                    setSceneModalOpen(true);
                  }}
                  className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-5 py-2.5 text-xs shadow-brand-glow"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Novo botão de cena
                </button>
              </div>

              {scenes.length === 0 ? (
                <div className="rounded-xl border border-border-default bg-bg-surface p-12 text-center">
                  <Sparkles className="w-8 h-8 text-accent-text mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm text-ink-primary font-bold">
                    Nenhum botão de cena cadastrado
                  </p>
                  <p className="text-xs text-ink-secondary mt-1">
                    Crie botões como Floresta, Batalha ou Taverna para conduzir a atmosfera da sua mesa.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-4">
                  {scenes.map((scene, index) => {
                    const isActive =
                      roomState?.activeSceneId === scene.id && roomState?.isPlaying;
                    const isSelectedScene = roomState?.activeSceneId === scene.id;
                    const linkedPlaylist = playlists.find((p) => p.id === scene.playlistId);
                    const linkedAmbient = tracks.find((t) => t.id === scene.ambientTrackId);
                    const shortcut = scene.shortcutKey ?? (index < 9 ? index + 1 : null);

                    return (
                      <div
                        key={scene.id}
                        className={`taste-card group relative rounded-xl border-2 p-5 overflow-hidden ${
                          isActive
                            ? 'bg-accent/10 border-accent scene-active-glow'
                            : isSelectedScene
                            ? 'bg-bg-elevated border-accent'
                            : 'border-border-subtle bg-bg-surface hover:border-border-strong hover:bg-bg-elevated'
                        }`}
                      >
                        {/* Subtle ambient corner tint */}
                        <div
                          className="pointer-events-none absolute -right-6 -top-6 w-32 h-32 rounded-full blur-2xl opacity-15 group-hover:opacity-25 transition-opacity duration-200"
                          style={{ backgroundColor: scene.color || '#cc001e' }}
                          aria-hidden="true"
                        />

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              ensureHostAudioUnlocked();
                              sendHostCommand('trigger_scene', { sceneId: scene.id });
                            }}
                            className="flex items-center gap-3.5 min-w-0 flex-1 text-left rounded-lg"
                            aria-label={`Disparar cena ${scene.name}${shortcut ? ` (atalho tecla ${shortcut})` : ''}`}
                          >
                            <span
                              className="w-14 h-14 rounded-lg flex items-center justify-center text-3xl shrink-0 border border-border-default bg-bg-base"
                              aria-hidden="true"
                            >
                              {scene.emoji}
                            </span>
                            <span className="min-w-0 block">
                              <span className="flex items-center gap-2">
                                <span className="font-display text-base font-bold text-ink-primary truncate">
                                  {scene.name}
                                </span>
                                {isActive && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent text-white shrink-0">
                                    No ar
                                  </span>
                                )}
                              </span>
                              <span className="block text-xs text-ink-secondary mt-0.5 truncate">
                                {linkedPlaylist
                                  ? linkedPlaylist.name
                                  : 'Sem playlist associada'}
                              </span>
                              {linkedAmbient && (
                                <span className="block text-xs text-accent-text mt-0.5 truncate font-medium">
                                  Ambiente: {linkedAmbient.title}
                                </span>
                              )}
                            </span>
                          </button>

                          <div className="flex flex-col items-end gap-2 shrink-0">
                            {shortcut && (
                              <span
                                className="w-7 h-7 rounded-md border border-border-default bg-bg-base text-xs font-mono font-bold text-ink-primary flex items-center justify-center"
                                title={`Atalho: Tecla ${shortcut}`}
                                aria-hidden="true"
                              >
                                {shortcut}
                              </span>
                            )}

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingScene(scene);
                                  setSceneModalOpen(true);
                                }}
                                aria-label={`Editar cena ${scene.name}`}
                                className="taste-btn p-1.5 rounded-md bg-bg-base text-ink-secondary hover:text-ink-primary border border-border-default"
                                title="Editar cena"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (
                                    window.confirm(`Deseja excluir a cena "${scene.name}"?`)
                                  ) {
                                    await api.deleteScene(scene.id);
                                    await refreshCatalog();
                                  }
                                }}
                                aria-label={`Excluir cena ${scene.name}`}
                                className="taste-btn p-1.5 rounded-md bg-bg-base text-accent-text hover:bg-accent/20 border border-border-default"
                                title="Excluir cena"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Current Queue Quick View */}
              {roomState && roomState.queue.length > 0 && (
                <div className="rounded-xl border border-border-default bg-bg-surface p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold text-ink-secondary">
                      Fila da playlist atual ({roomState.queue.length} faixas)
                    </h2>
                    {activePlaylist && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlaylistId(activePlaylist.id);
                          setViewMode('playlist');
                        }}
                        className="text-xs font-semibold text-accent-text hover:underline"
                      >
                        Editar ou reordenar playlist
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {roomState.queue.map((track, i) => {
                      const isCurrent = roomState.currentTrack?.id === track.id;
                      return (
                        <button
                          key={`${track.id}-${i}`}
                          type="button"
                          onClick={() => {
                            ensureHostAudioUnlocked();
                            sendHostCommand('set_track', { trackId: track.id });
                          }}
                          className={`taste-card flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left ${
                            isCurrent
                              ? 'border-accent bg-accent/15 text-ink-primary shadow-brand-glow-sm'
                              : 'border-border-subtle bg-bg-base hover:border-border-strong text-ink-secondary'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="text-xs font-mono tabular-nums text-ink-muted w-6 shrink-0">
                              {i + 1}.
                            </span>
                            <span className="text-xs font-semibold truncate text-ink-primary">
                              {track.title}
                            </span>
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-bg-elevated border border-border-default text-ink-secondary shrink-0">
                            {track.sourceType === 'youtube' ? 'YouTube' : 'MP3'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : viewMode === 'playlist' && isHost ? (
            /* ==================== PLAYLIST EDITOR VIEW ==================== */
            activePlaylist ? (
              <PlaylistEditorView
                playlist={activePlaylist}
                allTracks={tracks}
                activeProfileId={activeProfileId}
                currentTrackId={roomState?.currentTrack?.id || null}
                onPlayPlaylist={(pl, idx = 0) => {
                  ensureHostAudioUnlocked();
                  sendHostCommand('set_playlist', { playlistId: pl.id, startIndex: idx });
                }}
                onRefreshData={refreshCatalog}
                onSelectPlaylistId={setSelectedPlaylistId}
              />
            ) : (
              <div className="rounded-xl border border-border-default bg-bg-surface p-12 text-center space-y-3">
                <ListMusic className="w-9 h-9 text-accent-text mx-auto" aria-hidden="true" />
                <h1 className="font-display text-lg font-bold text-ink-primary">
                  Nenhuma playlist no perfil {activeProfile?.name || 'atual'}
                </h1>
                <p className="text-xs text-ink-secondary max-w-md mx-auto">
                  Cada mestre possui suas próprias playlists separadas. Crie sua primeira playlist agora ou importe uma playlist do YouTube na Biblioteca.
                </p>
                <button
                  type="button"
                  onClick={() => setCreatingPlaylist(true)}
                  className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover px-5 py-2.5 text-xs font-bold text-white shadow-brand-glow-sm"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Criar primeira playlist
                </button>
              </div>
            )
          ) : viewMode === 'library' && isHost ? (
            /* ==================== CENTRAL LIBRARY VIEW ==================== */
            <LibraryView
              tracks={tracks}
              playlists={playlists}
              activeProfileId={activeProfileId}
              activeProfileName={activeProfile?.name}
              maxUploadMb={maxUploadMb}
              storageProvider={healthInfo?.storageProvider}
              ephemeralStorage={healthInfo?.ephemeralStorage}
              currentTrackId={roomState?.currentTrack?.id || null}
              onPlayTrack={(track) => {
                ensureHostAudioUnlocked();
                sendHostCommand('set_track', { trackId: track.id });
              }}
              onRefreshData={refreshCatalog}
            />
          ) : (
            /* ==================== ATMOSPHERIC DARK LISTENER VIEW (/sala/:code) ==================== */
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
                      const nextCode = joinCodeInput.trim().toUpperCase();
                      setRoomCode(nextCode);
                      window.history.pushState({}, '', `/sala/${nextCode}`);
                    }
                  }}
                  className="flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    aria-label="Código da sala"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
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
                {/* Restrained atmospheric glow tinted by the active scene */}
                <div
                  className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-56 rounded-full blur-3xl opacity-20"
                  style={{
                    background: `radial-gradient(circle, ${sceneAccentColor} 0%, transparent 72%)`,
                  }}
                  aria-hidden="true"
                />

                {roomNotFoundError ? (
                  /* 404 Room Not Found Recovery State (T2-4) */
                  <div className="relative z-10 text-center space-y-5 py-4">
                    <div className="w-12 h-12 rounded-xl bg-accent/15 border border-accent/35 text-accent-text flex items-center justify-center mx-auto">
                      <AlertTriangle className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="space-y-2 max-w-md mx-auto">
                      <h2 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                        Sala não encontrada
                      </h2>
                      <p className="text-sm text-ink-secondary leading-relaxed">
                        {roomNotFoundError}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setJoinCodeInput('AB12CD');
                        setRoomCode('AB12CD');
                        window.history.pushState({}, '', '/sala/AB12CD');
                      }}
                      className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-6 py-2.5 text-xs shadow-brand-glow-sm"
                    >
                      Voltar para a sala principal (AB12CD)
                    </button>
                  </div>
                ) : !listenerUnlocked ? (
                  /* Unlock Gate (also re-shown on NotAllowedError) */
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
                          Na mesa agora: <strong className="text-ink-primary">{roomState.currentTrack.title}</strong>
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleUnlockListenerAudio}
                      className="taste-btn inline-flex items-center gap-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold px-8 py-3.5 text-sm shadow-brand-glow"
                    >
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {autoplayBlocked ? 'Clique para ativar o som' : 'Entrar e ouvir'}
                      </span>
                    </button>
                  </div>
                ) : (
                  /* Unlocked Atmospheric Listening View */
                  <div className="relative z-10 space-y-6">
                    {/* Active Scene & Playback State */}
                    <div className="flex items-center justify-between gap-4">
                      {activeScene ? (
                        <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold border border-accent/40 bg-accent/15 text-ink-primary">
                          <span aria-hidden="true">{activeScene.emoji}</span>
                          <span>Cena ativa: {activeScene.name}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-secondary">
                          Sem cena selecionada
                        </span>
                      )}

                      <span className="text-xs font-mono text-ink-secondary">
                        {roomState?.isPlaying ? 'Tocando agora' : 'Em pausa'}
                      </span>
                    </div>

                    {/* Track Title & Ambient Layer */}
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
                          onClick={() => setLocalMuted(!localMuted)}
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
                          onChange={(e) => {
                            setLocalMuted(false);
                            setLocalVolume(parseFloat(e.target.value));
                          }}
                          className="flex-1 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Subtle Sync Telemetry */}
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted pt-1 border-t border-border-subtle">
                      <span>Latência estimada: {Math.round(oneWayLatencySec * 1000)} ms</span>
                      <span>Sincronização automática ativa</span>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Isolated Bottom Player Bar (kills 2Hz re-renders of App!) */}
      <PlayerBar
        roomState={roomState}
        activeScene={activeScene}
        isHost={isHost}
        listenerUnlocked={listenerUnlocked}
        showVolumeControl={!isListenerView}
        localVolume={localVolume}
        localMuted={localMuted}
        onToggleMute={() => setLocalMuted((m) => !m)}
        onLocalVolumeChange={(v) => {
          setLocalMuted(false);
          setLocalVolume(v);
        }}
        deckARef={deckARef}
        deckBRef={deckBRef}
        activeDeckRef={activeDeckRef}
        ytPlayerRef={ytPlayerRef}
        autoAdvanceLockRef={autoAdvanceLockRef}
        getExpectedPositionSec={getExpectedPositionSec}
        onHostCommand={sendHostCommand}
        onEnsureUnlocked={ensureHostAudioUnlocked}
        onReportPositionRef={currentPositionGetterRef}
        ytDurationSec={ytDurationSec}
      />

      {/* Scene Create/Edit Modal */}
      <SceneModal
        open={sceneModalOpen}
        initialScene={editingScene}
        playlists={playlists}
        ambientTracks={tracks.filter((t) => t.sourceType === 'mp3')}
        onClose={() => setSceneModalOpen(false)}
        onSave={async (payload) => {
          if (editingScene) {
            await api.updateScene(editingScene.id, payload);
          } else {
            await api.createScene({ ...payload, profileId: activeProfileId });
          }
          await refreshCatalog();
        }}
      />

      {/* Master Profiles Manager Modal */}
      <ProfileManagerModal
        open={profileModalOpen}
        profiles={profiles}
        activeProfileId={activeProfileId}
        onSelectProfile={handleSelectProfile}
        onProfilesChanged={handleProfilesChanged}
        onClose={() => setProfileModalOpen(false)}
      />

      {/* Host Authentication Modal (Universal Password -> Master Profile Selection) */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAuthModal();
          }}
        >
          <div
            ref={authDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={authTitleId}
            tabIndex={-1}
            className="w-full max-w-md rounded-xl border border-border-default bg-bg-surface p-6 space-y-4 shadow-card-elevated"
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h2
                id={authTitleId}
                className="font-display text-base font-bold text-ink-primary flex items-center gap-2"
              >
                {authStep === 'password' ? (
                  <>
                    <Lock className="w-4 h-4 text-accent-text" aria-hidden="true" />
                    Autenticação do Mestre
                  </>
                ) : (
                  <>
                    <UserCog className="w-4 h-4 text-accent-text" aria-hidden="true" />
                    Selecione seu Perfil de Mestre
                  </>
                )}
              </h2>
              <button
                type="button"
                onClick={closeAuthModal}
                aria-label="Fechar modal de autenticação"
                className="taste-btn p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs text-ink-primary"
              >
                {authError}
              </div>
            )}

            {authStep === 'password' ? (
              <>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Informe a senha universal de mestre para liberar o painel de controle e escolher o seu perfil de playlists.
                </p>

                <form onSubmit={handleHostLogin} className="space-y-4">
                  <input
                    type="password"
                    aria-label="Senha universal de mestre"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Senha universal de mestre"
                    className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:border-accent"
                    autoFocus
                  />
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={closeAuthModal}
                      className="taste-btn rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="taste-btn rounded-lg bg-accent hover:bg-accent-hover px-5 py-2 text-xs font-bold text-white shadow-brand-glow-sm"
                    >
                      Continuar
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Senha confirmada! Escolha qual perfil de mestre você vai usar nesta sessão (cada perfil mantém suas playlists e cenas separadas):
                </p>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {profiles.map((profile) => {
                    const isLastUsed = profile.id === activeProfileId;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => handleCompleteHostProfileSelection(profile.id)}
                        className={`taste-card w-full text-left rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          isLastUsed
                            ? 'border-accent bg-accent/15'
                            : 'border-border-subtle bg-bg-base hover:border-accent/60 hover:bg-bg-elevated'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-9 h-9 rounded-md flex items-center justify-center text-lg border shrink-0"
                            style={{
                              backgroundColor: `${profile.color || '#cc001e'}18`,
                              borderColor: `${profile.color || '#cc001e'}55`,
                            }}
                            aria-hidden="true"
                          >
                            {profile.avatar}
                          </span>
                          <span className="min-w-0 block">
                            <span className="block text-xs font-bold text-ink-primary truncate">
                              {profile.name}
                            </span>
                            <span className="block text-[11px] font-mono tabular-nums text-ink-secondary">
                              {profile.playlistCount ?? 0} playlists · {profile.sceneCount ?? 0} cenas
                            </span>
                          </span>
                        </span>
                        <span className="text-xs font-semibold text-accent-text shrink-0">
                          Entrar
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick create new profile right inside login */}
                <form
                  onSubmit={handleQuickCreateProfile}
                  className="pt-3 border-t border-border-subtle space-y-2.5"
                >
                  <span className="block text-xs font-semibold text-ink-secondary">
                    Ou criar novo perfil de mestre:
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Ícone do novo perfil"
                      value={quickProfileAvatar}
                      onChange={(e) => setQuickProfileAvatar(e.target.value)}
                      className="rounded-lg border border-border-default bg-bg-base px-2 py-2 text-base focus:border-accent"
                      title="Ícone do perfil"
                    >
                      {['🧙', '👑', '🐉', '⚔️', '🎲', '🦇', '🕯️', '🔮'].map((em) => (
                        <option key={em} value={em}>
                          {em}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Nome do novo perfil de mestre"
                      value={quickProfileName}
                      onChange={(e) => setQuickProfileName(e.target.value)}
                      placeholder="Nome do novo mestre..."
                      className="flex-1 rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
                    />
                    <button
                      type="submit"
                      disabled={!quickProfileName.trim() || creatingQuickProfile}
                      className="taste-btn rounded-lg bg-accent hover:bg-accent-hover px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                    >
                      {creatingQuickProfile ? '...' : 'Criar'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

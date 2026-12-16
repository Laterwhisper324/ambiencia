import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Play,
  Plus,
  Sparkles,
  Library,
  ListMusic,
  Users,
  Check,
  Lock,
  Unlock,
  CloudRain,
  Sliders,
  Headphones,
  Wifi,
  WifiOff,
  RefreshCw,
  Share2,
  X,
  ChevronDown,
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
  getStoredHostPassword,
  getStoredHostToken,
  getStoredProfileId,
  setStoredHostPassword,
  setStoredHostToken,
  setStoredProfileId,
  type ServerHealthInfo,
} from './services/api';
import { YouTubeEmbedPlayer } from './components/YouTubeEmbedPlayer';
import { SceneModal } from './components/SceneModal';
import { LibraryView } from './components/LibraryView';
import { PlaylistEditorView } from './components/PlaylistEditorView';
import { ProfileManagerModal } from './components/ProfileManagerModal';
import { WalrusLogo } from './components/WalrusLogo';
import { InteractiveBackground } from './components/InteractiveBackground';
import { PlayerBar } from './components/PlayerBar';
import { ListenerView } from './components/ListenerView';
import { SceneGridView } from './components/SceneGridView';
import { HostAuthModal } from './components/HostAuthModal';
import { useFeedback } from './components/FeedbackContext';
import { useAudioEngine } from './hooks/useAudioEngine';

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
  const { toast } = useFeedback();

  // Navigation & role state
  const [viewMode, setViewMode] = useState<'scenes' | 'library' | 'playlist' | 'listener'>(
    initialRoute.isListenerRoute ? 'listener' : 'scenes'
  );
  const [isHost, setIsHost] = useState<boolean>(!initialRoute.isListenerRoute);
  const [roomCode, setRoomCode] = useState<string>(initialRoute.roomCode);
  const [listenerUnlocked, setListenerUnlocked] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);

  // Server cold-start & health info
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

  // Local playback & UI state
  const [localVolume, setLocalVolume] = useState<number>(1);
  const [localMuted, setLocalMuted] = useState<boolean>(false);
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

  // Socket & Clock sync refs
  const socketRef = useRef<Socket | null>(null);
  const oneWayLatencySecRef = useRef<number>(0);
  const clockOffsetMsRef = useRef<number>(0);
  const clockOffsetSamplesRef = useRef<number[]>([]);
  const lastStateVersionRef = useRef<number>(0);
  const reportedYtDurationTrackRef = useRef<string | null>(null);
  const ytConsecutiveErrorsRef = useRef<number>(0);
  const currentPositionGetterRef = useRef<() => number>(() => 0);

  const isHostRef = useRef<boolean>(isHost);
  const listenerUnlockedRef = useRef<boolean>(listenerUnlocked);
  const roomStateRef = useRef<RoomPlaybackState | null>(roomState);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    listenerUnlockedRef.current = listenerUnlocked;
  }, [listenerUnlocked]);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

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

  const getExpectedPositionSec = useCallback((): number => {
    const pkt = lastPacketRef.current;
    if (!pkt.isPlaying) {
      return Math.max(0, pkt.basePositionSec);
    }
    const hasClockOffset = clockOffsetSamplesRef.current.length > 0 && pkt.serverUpdatedAtMs > 0;
    const elapsedSec = hasClockOffset
      ? Math.max(0, (Date.now() + clockOffsetMsRef.current - pkt.serverUpdatedAtMs) / 1000)
      : Math.max(0, (performance.now() - pkt.receivedPerfMs) / 1000) +
        oneWayLatencySecRef.current;

    const rawPos = Math.max(0, pkt.basePositionSec + elapsedSec);
    if (pkt.durationSec > 0) {
      return Math.min(rawPos, Math.max(0, pkt.durationSec - 0.1));
    }
    return rawPos;
  }, []);

  const handleAutoplayBlocked = useCallback(() => {
    setAutoplayBlocked(true);
    setListenerUnlocked(false);
  }, []);

  const handleTrackChangedResetErrors = useCallback(() => {
    ytConsecutiveErrorsRef.current = 0;
    setYtErrorNotice(null);
  }, []);

  // Modular Audio Engine Hook (dual-deck crossfade, ambient fade, visibility resync)
  const {
    deckARef,
    deckBRef,
    activeDeckRef,
    ambientAudioRef,
    ytPlayerRef,
    autoAdvanceLockRef,
    isCrossfading,
    applyPlaybackStateToEngines,
    handleVisibilityResync,
    primeDecksOnGesture,
    seekLocalImmediately,
  } = useAudioEngine({
    roomState,
    roomStateRef,
    isHostRef,
    localVolume,
    localMuted,
    listenerUnlocked,
    listenerUnlockedRef,
    getExpectedPositionSec,
    onAutoplayBlocked: handleAutoplayBlocked,
    onTrackChangedResetErrors: handleTrackChangedResetErrors,
  });

  // Cold-start detection & server health check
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

  // Fetch catalog ONLY when authenticated as Host (listeners use activeSceneSummary)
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

  // Ingest RoomPlaybackState from Socket.IO or HTTP REST (discard stale stateVersion)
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
        seekLocalImmediately(targetSec);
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
    [roomCode, applyIncomingRoomState, seekLocalImmediately]
  );

  // Connect Socket.IO + HTTP REST fallback with clock offset & clientId presence deduplication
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

  // Host periodic sync heartbeat every 5s while playing (reports durationSec for server auto-advance)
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
  }, [
    isHost,
    roomState?.isPlaying,
    roomState?.currentTrack,
    activeDeckRef,
    deckARef,
    deckBRef,
    ytPlayerRef,
    sendHostCommand,
  ]);

  // Unlock browser autoplay ("Entrar e ouvir" / "Clique para ativar o som")
  const handleUnlockListenerAudio = useCallback(() => {
    listenerUnlockedRef.current = true;
    setListenerUnlocked(true);
    setAutoplayBlocked(false);
    primeDecksOnGesture();

    if (roomStateRef.current) {
      applyPlaybackStateToEngines(roomStateRef.current, false, false);
    }
  }, [primeDecksOnGesture, applyPlaybackStateToEngines]);

  const ensureHostAudioUnlocked = useCallback(() => {
    if (!listenerUnlockedRef.current) {
      listenerUnlockedRef.current = true;
      setListenerUnlocked(true);
      setAutoplayBlocked(false);
    }
  }, []);

  // Re-emit room:join immediately when toggling Host <-> Listener so presence updates live for all tabs
  const reemitRoomJoinPresence = useCallback(
    (asHost: boolean) => {
      const socket = socketRef.current;
      if (!socket?.connected) return;
      socket.emit(
        'room:join',
        {
          code: roomCode,
          clientId: getClientId(),
          password: asHost ? getStoredHostPassword() : '',
          hostToken: asHost ? getStoredHostToken() : '',
        },
        (res?: { ok?: boolean; state?: RoomPlaybackState }) => {
          if (res?.ok && res.state) {
            setListenerCount(res.state.listenerCount ?? 0);
            if (typeof res.state.hostOnline === 'boolean') {
              setHostOnline(res.state.hostOnline);
            }
          }
        }
      );
    },
    [roomCode]
  );

  // Host keyboard shortcuts: 1..9 trigger scenes, Space toggles Play/Pause (even when focus is on a scene button)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isHost) return;
      if (sceneModalOpen || profileModalOpen || authModalOpen) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;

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

      if (e.code === 'Space' || e.key === ' ') {
        // Avoid double-toggle when focus is on AnimatedPlayButton itself or on a link
        if (tag === 'a' || target?.closest('[data-play-toggle="true"]')) return;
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

  // Handle YouTube IFrame errors (100/101/150) with notice + auto-skip for Host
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

  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/sala/${roomCode}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    toast(`Link da sala /sala/${roomCode} copiado.`, 'success');
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleCreateNewRoom = async () => {
    try {
      const { state, hostToken } = await api.createRoom();
      setStoredHostToken(hostToken);
      setRoomCode(state.code);
      setJoinCodeInput(state.code);
      setIsHost(true);
      window.history.pushState({}, '', `/`);
      toast(`Nova sala ${state.code} criada.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao criar sala.', 'error');
    }
  };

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
      toast(`Playlist "${playlist.name}" criada.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao criar playlist.', 'error');
    }
  };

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
          // Continue with currently loaded profiles
        }
        setAuthStep('profile');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Senha inválida.');
    }
  };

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
    reemitRoomJoinPresence(true);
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
      toast(`Perfil "${profile.name}" criado.`, 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao criar perfil de mestre.');
    } finally {
      setCreatingQuickProfile(false);
    }
  };

  const handleSwitchRoom = useCallback((nextCode: string) => {
    setJoinCodeInput(nextCode);
    setRoomCode(nextCode);
    window.history.pushState({}, '', `/sala/${nextCode}`);
  }, []);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;

  const activeScene: ActiveSceneSummary | null =
    roomState?.activeSceneSummary ??
    scenes.find((s) => s.id === roomState?.activeSceneId) ??
    null;

  const activePlaylist =
    playlists.find((p) => p.id === (selectedPlaylistId || roomState?.activePlaylistId)) ||
    playlists[0] ||
    null;

  const isListenerView = !isHost || viewMode === 'listener';

  return (
    <div className="h-screen flex flex-col bg-bg-base text-ink-primary font-sans relative overflow-hidden">
      <InteractiveBackground />

      {/* Dual-Deck HTML5 Audio Elements + Ambient Loop Element */}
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

      {/* YouTube IFrame Player (>=200x200px docked mini-player when active & unlocked) */}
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
            if (
              isHostRef.current &&
              currentId &&
              reportedYtDurationTrackRef.current !== currentId
            ) {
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
            handleAutoplayBlocked();
          }
        }}
      />

      {/* Top Navigation & Live Room Bar (single-line fit 1280px–1440px+) */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-base/95 backdrop-blur-md px-4 xl:px-5 py-2.5">
        <div className="flex items-center justify-between gap-2 xl:gap-3 flex-nowrap">
          <button
            type="button"
            onClick={() => setViewMode(isHost ? 'scenes' : 'listener')}
            className="flex items-center gap-2.5 text-left group rounded-lg pr-1 shrink-0 whitespace-nowrap"
            aria-label="Ir para a tela principal do Ambiência"
          >
            <span className="taste-btn group-hover:scale-105 flex items-center justify-center shrink-0">
              <WalrusLogo size={32} />
            </span>
            <span>
              <span className="block font-display text-base font-bold tracking-tight text-ink-primary leading-none">
                Ambiência
              </span>
              <span className="hidden 2xl:block text-[11px] text-ink-secondary mt-0.5 leading-none">
                Mesa sonora sincronizada
              </span>
            </span>
          </button>

          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-1 rounded-lg bg-bg-surface p-1 border border-border-default shrink-0"
          >
            {isHost && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('scenes')}
                  aria-current={viewMode === 'scenes' ? 'page' : undefined}
                  className={`taste-btn whitespace-nowrap flex items-center gap-1.5 rounded-md px-2.5 xl:px-3 py-1.5 text-xs font-semibold ${
                    viewMode === 'scenes'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Cenas</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('playlist')}
                  aria-current={viewMode === 'playlist' ? 'page' : undefined}
                  className={`taste-btn whitespace-nowrap flex items-center gap-1.5 rounded-md px-2.5 xl:px-3 py-1.5 text-xs font-semibold ${
                    viewMode === 'playlist'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Playlists</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode('library')}
                  aria-current={viewMode === 'library' ? 'page' : undefined}
                  className={`taste-btn whitespace-nowrap flex items-center gap-1.5 rounded-md px-2.5 xl:px-3 py-1.5 text-xs font-semibold ${
                    viewMode === 'library'
                      ? 'bg-accent text-white shadow-brand-glow-sm'
                      : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
                  }`}
                >
                  <Library className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Biblioteca</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setViewMode('listener')}
              aria-current={viewMode === 'listener' ? 'page' : undefined}
              className={`taste-btn whitespace-nowrap flex items-center gap-1.5 rounded-md px-2.5 xl:px-3 py-1.5 text-xs font-semibold ${
                viewMode === 'listener'
                  ? 'bg-ink-primary text-bg-base shadow-sm'
                  : 'text-ink-primary bg-bg-elevated hover:bg-bg-hover'
              }`}
            >
              <Headphones
                className={`w-3.5 h-3.5 shrink-0 ${
                  viewMode === 'listener' ? 'text-accent' : 'text-accent-text'
                }`}
                aria-hidden="true"
              />
              <span>Modo ouvinte</span>
            </button>
          </nav>

          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                connStatus === 'connected'
                  ? 'border-status-ok/30 bg-status-ok/10 text-emerald-300'
                  : connStatus === 'reconnecting'
                  ? 'border-status-warn/30 bg-status-warn/10 text-amber-300'
                  : 'border-accent/35 bg-accent/10 text-accent-text'
              }`}
            >
              {connStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : connStatus === 'reconnecting' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {connStatus === 'connected'
                  ? 'Sincronizado'
                  : connStatus === 'reconnecting'
                  ? 'Reconectando...'
                  : 'Desconectado'}
              </span>
            </div>

            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-bg-surface px-2.5 py-1 text-xs text-ink-primary whitespace-nowrap shrink-0"
              title={`${listenerCount} ${
                listenerCount === 1 ? 'ouvinte conectado' : 'ouvintes conectados'
              } nesta sala em tempo real`}
            >
              <Users className="w-3.5 h-3.5 text-accent-text shrink-0" aria-hidden="true" />
              <span className="font-mono font-bold tabular-nums">{listenerCount}</span>
              <span className="hidden 2xl:inline text-ink-secondary">
                {listenerCount === 1 ? 'ouvinte' : 'ouvintes'}
              </span>
            </div>

            <div className="flex items-center rounded-lg border border-border-default bg-bg-surface overflow-hidden shrink-0">
              <span
                className="px-2.5 py-1 text-xs font-mono font-bold text-accent-text tracking-wider whitespace-nowrap"
                title={`Link da sala: /sala/${roomCode}`}
              >
                {roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="taste-btn border-l border-border-default px-2.5 py-1 text-xs text-ink-primary hover:bg-accent hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Copiar link para ouvintes"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-status-ok shrink-0" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-accent-text shrink-0" aria-hidden="true" />
                    <span>Compartilhar</span>
                  </>
                )}
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={handleCreateNewRoom}
                className="taste-btn rounded-lg border border-border-default bg-bg-surface hover:bg-bg-hover px-2.5 py-1 text-xs text-ink-secondary hover:text-ink-primary whitespace-nowrap shrink-0"
                title="Gerar nova sala com código curto"
              >
                + Nova sala
              </button>
            )}

            {isHost && activeProfile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-surface hover:border-accent hover:bg-bg-elevated px-2.5 py-1 text-xs font-semibold text-ink-primary whitespace-nowrap shrink-0"
                title={`Perfil ativo: ${activeProfile.name} (clique para trocar ou criar perfis de mestre)`}
              >
                <span className="text-sm leading-none shrink-0" aria-hidden="true">
                  {activeProfile.avatar}
                </span>
                <span className="max-w-[96px] xl:max-w-[116px] truncate">
                  {activeProfile.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isHost) {
                  setIsHost(false);
                  setViewMode('listener');
                  reemitRoomJoinPresence(false);
                } else {
                  setAuthStep('password');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }
              }}
              className={`taste-btn inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold border whitespace-nowrap shrink-0 ${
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
                  <Unlock className="w-3.5 h-3.5 text-accent-text shrink-0" aria-hidden="true" />
                  <span>Anfitrião ativo</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
                  <span>Painel do mestre</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Cold-start notice after 3s without server response */}
      {wakingServer && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-20 border-b border-status-warn/35 bg-status-warn/10 px-6 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-2.5"
        >
          <RefreshCw
            className="w-3.5 h-3.5 animate-spin text-status-warn shrink-0"
            aria-hidden="true"
          />
          <span>
            Acordando servidor gratuito… Isso pode levar alguns segundos na primeira conexão.
          </span>
        </div>
      )}

      {/* YouTube playback error notice */}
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
        {isHost && (
          <aside className="w-72 xl:w-80 bg-bg-base border-r border-border-subtle p-4 pb-32 overflow-y-auto space-y-6 shrink-0 h-full">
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
                  const isSelected = viewMode === 'playlist' && activePlaylist?.id === pl.id;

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
            <SceneGridView
              scenes={scenes}
              playlists={playlists}
              tracks={tracks}
              roomState={roomState}
              activePlaylist={activePlaylist}
              isCrossfading={isCrossfading}
              onCreateScene={() => {
                setEditingScene(null);
                setSceneModalOpen(true);
              }}
              onEditScene={(scene) => {
                setEditingScene(scene);
                setSceneModalOpen(true);
              }}
              onDeleteScene={async (scene) => {
                await api.deleteScene(scene.id);
                await refreshCatalog();
              }}
              onTriggerScene={(sceneId) => {
                ensureHostAudioUnlocked();
                sendHostCommand('trigger_scene', { sceneId });
              }}
              onSelectTrack={(trackId) => {
                ensureHostAudioUnlocked();
                sendHostCommand('set_track', { trackId });
              }}
              onOpenPlaylistEditor={(playlistId) => {
                setSelectedPlaylistId(playlistId);
                setViewMode('playlist');
              }}
            />
          ) : viewMode === 'playlist' && isHost ? (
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
            <ListenerView
              roomCode={roomCode}
              roomState={roomState}
              roomNotFoundError={roomNotFoundError}
              activeScene={activeScene}
              hostOnline={hostOnline}
              listenerCount={listenerCount}
              listenerUnlocked={listenerUnlocked}
              autoplayBlocked={autoplayBlocked}
              localVolume={localVolume}
              localMuted={localMuted}
              oneWayLatencySec={oneWayLatencySec}
              joinCodeInput={joinCodeInput}
              onJoinCodeInputChange={setJoinCodeInput}
              onSwitchRoom={handleSwitchRoom}
              onUnlockAudio={handleUnlockListenerAudio}
              onToggleMute={() => setLocalMuted((m) => !m)}
              onVolumeChange={(v) => {
                setLocalMuted(false);
                setLocalVolume(v);
              }}
            />
          )}
        </main>
      </div>

      {/* Isolated Bottom Player Bar */}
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

      <SceneModal
        open={sceneModalOpen}
        initialScene={editingScene}
        playlists={playlists}
        ambientTracks={tracks.filter((t) => t.sourceType === 'mp3')}
        onClose={() => setSceneModalOpen(false)}
        onSave={async (payload) => {
          if (editingScene) {
            await api.updateScene(editingScene.id, payload);
            toast(`Cena "${payload.name}" atualizada.`, 'success');
          } else {
            await api.createScene({ ...payload, profileId: activeProfileId });
            toast(`Cena "${payload.name}" criada.`, 'success');
          }
          await refreshCatalog();
        }}
      />

      <ProfileManagerModal
        open={profileModalOpen}
        profiles={profiles}
        activeProfileId={activeProfileId}
        onSelectProfile={handleSelectProfile}
        onProfilesChanged={handleProfilesChanged}
        onClose={() => setProfileModalOpen(false)}
      />

      <HostAuthModal
        open={authModalOpen}
        step={authStep}
        passwordInput={passwordInput}
        authError={authError}
        profiles={profiles}
        activeProfileId={activeProfileId}
        quickProfileName={quickProfileName}
        quickProfileAvatar={quickProfileAvatar}
        creatingQuickProfile={creatingQuickProfile}
        onPasswordChange={setPasswordInput}
        onSubmitPassword={handleHostLogin}
        onSelectProfile={handleCompleteHostProfileSelection}
        onQuickProfileNameChange={setQuickProfileName}
        onQuickProfileAvatarChange={setQuickProfileAvatar}
        onSubmitQuickProfile={handleQuickCreateProfile}
        onClose={closeAuthModal}
      />
    </div>
  );
};

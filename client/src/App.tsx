import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io, type Socket } from 'socket.io-client';
import { motion, useReducedMotion } from 'motion/react';
import {
  Play,
  Plus,
  Sparkles,
  Library,
  ListMusic,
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
  Search,
} from 'lucide-react';
import type {
  ActiveSceneSummary,
  ConnectionStatus,
  MasterProfile,
  Playlist,
  PulseKind,
  RoomListener,
  RoomPlaybackState,
  RoomPulseEvent,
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
  getStoredListenerName,
  getStoredLocalAmbientVolume,
  getStoredLocalMusicVolume,
  getStoredProfileId,
  setStoredHostPassword,
  setStoredHostToken,
  setStoredListenerName,
  setStoredLocalAmbientVolume,
  setStoredLocalMusicVolume,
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
import { useConnectionTelemetry } from './hooks/useConnectionTelemetry';
import { ConnectionBoardDrawer } from './components/ConnectionBoardDrawer';
import { ConnectedListenersPopover } from './components/ConnectedListenersPopover';
import { CommandPalette } from './components/CommandPalette';
import { ProfileIcon, containsEmoji, stripEmoji, stripEmojiInput } from './utils/icons';
import { uiSounds } from './utils/uiSounds';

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
  const shouldReduceMotion = useReducedMotion();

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
  const [listeners, setListeners] = useState<RoomListener[]>([]);
  const [hostOnline, setHostOnline] = useState<boolean>(!initialRoute.isListenerRoute);
  const [listenerName, setListenerName] = useState<string>(() => getStoredListenerName());
  const [recentPulses, setRecentPulses] = useState<RoomPulseEvent[]>([]);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(false);
  const [commandOpen, setCommandOpen] = useState<boolean>(false);

  const {
    telemetry,
    clockOffsetMsRef,
    oneWayLatencySecRef,
    hasSamplesRef,
    recordSample: recordClockOffsetSample,
    setTransport: setConnectionTransport,
    recordReconnect,
  } = useConnectionTelemetry();

  // Local playback & UI state
  const [localVolume, setLocalVolume] = useState<number>(() => getStoredLocalMusicVolume());
  const [localAmbientVolume, setLocalAmbientVolume] = useState<number>(() =>
    getStoredLocalAmbientVolume()
  );
  const [localMuted, setLocalMuted] = useState<boolean>(false);
  const [ytDurationSec, setYtDurationSec] = useState<number>(0);
  const [ytErrorNotice, setYtErrorNotice] = useState<string | null>(null);

  // Modals & UI helpers
  const [sceneModalOpen, setSceneModalOpen] = useState<boolean>(false);
  const [editingScene, setEditingScene] = useState<SceneButton | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState<string>('');
  const [newPlaylistEmojiHint, setNewPlaylistEmojiHint] = useState<boolean>(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState<boolean>(false);
  const [ambientPickerOpen, setAmbientPickerOpen] = useState<boolean>(false);
  const [ambientSearch, setAmbientSearch] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authStep, setAuthStep] = useState<'password' | 'profile'>('password');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingHostState, setPendingHostState] = useState<RoomPlaybackState | null>(null);
  const [quickProfileName, setQuickProfileName] = useState<string>('');
  const [quickProfileAvatar, setQuickProfileAvatar] = useState<string>('crown');
  const [creatingQuickProfile, setCreatingQuickProfile] = useState<boolean>(false);
  const [joinCodeInput, setJoinCodeInput] = useState<string>(initialRoute.roomCode);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthStep('password');
    setAuthError(null);
  }, []);

  // Socket & Clock sync refs
  const socketRef = useRef<Socket | null>(null);
  const lastStateVersionRef = useRef<number>(0);
  const reportedYtDurationTrackRef = useRef<string | null>(null);
  const ytConsecutiveErrorsRef = useRef<number>(0);
  const currentPositionGetterRef = useRef<() => number>(() => 0);
  const triggerManualResyncRef = useRef<() => void>(() => {});

  const isHostRef = useRef<boolean>(isHost);
  const listenerUnlockedRef = useRef<boolean>(listenerUnlocked);
  const roomStateRef = useRef<RoomPlaybackState | null>(roomState);
  const listenerNameRef = useRef<string>(listenerName);
  const activeProfileNameRef = useRef<string>('');

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    listenerUnlockedRef.current = listenerUnlocked;
  }, [listenerUnlocked]);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  useEffect(() => {
    listenerNameRef.current = listenerName;
  }, [listenerName]);

  useEffect(() => {
    const match = profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
    activeProfileNameRef.current = stripEmoji(match?.name);
  }, [profiles, activeProfileId]);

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

  const getExpectedPositionSec = useCallback((): number => {
    const pkt = lastPacketRef.current;
    if (!pkt.isPlaying) {
      return Math.max(0, pkt.basePositionSec);
    }
    const hasClockOffset = hasSamplesRef.current.length > 0 && pkt.serverUpdatedAtMs > 0;
    const elapsedSec = hasClockOffset
      ? Math.max(0, (Date.now() + clockOffsetMsRef.current - pkt.serverUpdatedAtMs) / 1000)
      : Math.max(0, (performance.now() - pkt.receivedPerfMs) / 1000) +
        oneWayLatencySecRef.current;

    const rawPos = Math.max(0, pkt.basePositionSec + elapsedSec);
    if (pkt.durationSec > 0) {
      return Math.min(rawPos, Math.max(0, pkt.durationSec - 0.1));
    }
    return rawPos;
  }, [clockOffsetMsRef, hasSamplesRef, oneWayLatencySecRef]);

  const handleAutoplayBlocked = useCallback(() => {
    setAutoplayBlocked(true);
    setListenerUnlocked(false);
  }, []);

  const handleTrackChangedResetErrors = useCallback(() => {
    ytConsecutiveErrorsRef.current = 0;
    setYtErrorNotice(null);
  }, []);

  // Modular Audio Engine Hook (dual-deck crossfade, ambient MP3+YouTube loop, visibility resync)
  const {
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
  } = useAudioEngine({
    roomState,
    roomStateRef,
    isHostRef,
    localVolume,
    localAmbientVolume,
    useSeparateAmbientVolume: !isHost || viewMode === 'listener',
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
      if (Array.isArray(incoming.listeners)) {
        setListeners(incoming.listeners);
      }
      if (typeof incoming.hostOnline === 'boolean') {
        setHostOnline(incoming.hostOnline);
      }
    },
    [applyPlaybackStateToEngines]
  );

  // Send host command via Socket.IO with 3s ack timeout fallback to HTTP REST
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

      const sendViaHttp = () => {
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
      };

      const socket = socketRef.current;
      if (socket?.connected) {
        let settled = false;
        const ackTimeout =
          action === 'sync_heartbeat'
            ? null
            : window.setTimeout(() => {
                if (!settled) {
                  settled = true;
                  sendViaHttp();
                }
              }, 3000);

        socket.emit(
          'host:command',
          {
            code: roomCode,
            password: getStoredHostPassword(),
            hostToken: getStoredHostToken(),
            action,
            ...extra,
          },
          (ackRes?: { ok?: boolean; error?: string; state?: RoomPlaybackState }) => {
            if (settled) return;
            settled = true;
            if (ackTimeout) window.clearTimeout(ackTimeout);
            if (ackRes?.ok && ackRes.state && action !== 'sync_heartbeat') {
              applyIncomingRoomState(ackRes.state, isExplicitSeek);
            }
          }
        );
        return;
      }

      sendViaHttp();
    },
    [roomCode, applyIncomingRoomState, seekLocalImmediately, clockOffsetMsRef]
  );

  // Send silent monochrome atmosphere pulse to the room
  const handleSendRoomPulse = useCallback(
    (kind: PulseKind) => {
      const senderIsHost = isHostRef.current;
      const senderName = senderIsHost
        ? activeProfileNameRef.current || 'Mestre'
        : listenerNameRef.current || null;

      if (socketRef.current?.connected) {
        socketRef.current.emit('room:pulse', {
          code: roomCode,
          kind,
          senderName,
        });
      } else {
        const localPulse: RoomPulseEvent = {
          id: `local-${Date.now()}`,
          code: roomCode,
          kind,
          senderName,
          senderIsHost,
          sentAt: Date.now(),
        };
        setRecentPulses((prev) => [...prev.slice(-6), localPulse]);
        window.setTimeout(() => {
          setRecentPulses((prev) => prev.filter((p) => p.id !== localPulse.id));
        }, 5200);
      }
    },
    [roomCode]
  );

  // Save optional listener display name locally (no login) and broadcast live presence update
  const handleListenerNameChange = useCallback(
    (rawName: string) => {
      const cleaned = stripEmoji(rawName).slice(0, 32);
      listenerNameRef.current = cleaned;
      setListenerName(cleaned);
      setStoredListenerName(cleaned);

      const socket = socketRef.current;
      if (socket?.connected) {
        socket.emit(
          'room:set_name',
          { code: roomCode, displayName: cleaned || null },
          (res?: { ok?: boolean; listeners?: RoomListener[] }) => {
            if (res?.ok && Array.isArray(res.listeners)) {
              setListeners(res.listeners);
              setListenerCount(res.listeners.length);
            }
          }
        );
      }
    },
    [roomCode]
  );

  const handlePingNow = useCallback(() => {
    const socket = socketRef.current;
    if (socket?.connected) {
      socket.emit('clock:ping', { clientSentAt: Date.now() });
    } else {
      const startedAt = Date.now();
      api
        .getRoom(roomCode)
        .then((res) => {
          if (res.state?.serverNow) {
            recordClockOffsetSample(startedAt, res.state.serverNow);
          }
        })
        .catch(() => {});
    }
  }, [roomCode, recordClockOffsetSample]);

  // Connect Socket.IO (infinite exponential backoff) + adaptive HTTP fallback + burst NTP sync
  useEffect(() => {
    let isDisposed = false;
    let initialAuthChecked = false;
    let hasConnectedOnce = false;
    let httpBackoffMs = 2500;
    let httpTimer: number | null = null;
    const burstTimers: number[] = [];
    lastStateVersionRef.current = 0;
    setRoomNotFoundError(null);

    const clearBurstTimers = () => {
      while (burstTimers.length > 0) {
        const t = burstTimers.pop();
        if (t !== undefined) window.clearTimeout(t);
      }
    };

    const emitClockBurst = (sock: Socket) => {
      clearBurstTimers();
      [0, 350, 750].forEach((delay) => {
        const id = window.setTimeout(() => {
          if (!isDisposed && sock.connected) {
            sock.emit('clock:ping', { clientSentAt: Date.now() });
          }
        }, delay);
        burstTimers.push(id);
      });
    };

    const syncViaHttp = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnStatus('disconnected');
        return;
      }
      const startedAt = Date.now();
      try {
        const res = await api.getRoom(roomCode);
        if (isDisposed || !res.state) return;

        serverRespondedRef.current = true;
        setWakingServer(false);
        setRoomNotFoundError(null);
        httpBackoffMs = 2500;

        if (!socketRef.current?.connected) {
          setConnectionTransport('http');
        }
        if (res.state.serverNow) {
          recordClockOffsetSample(startedAt, res.state.serverNow);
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
            if (!listenerUnlockedRef.current) {
              setListenerUnlocked(false);
            }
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
          if (Array.isArray(res.state.listeners)) {
            setListeners(res.state.listeners);
          }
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
        httpBackoffMs = Math.min(10000, Math.round(httpBackoffMs * 1.6));
        if (!socketRef.current?.connected) {
          setConnStatus(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'disconnected'
              : 'reconnecting'
          );
        }
      }
    };

    const scheduleNextHttpPoll = () => {
      if (isDisposed) return;
      if (httpTimer !== null) window.clearTimeout(httpTimer);
      const jitter = Math.round(Math.random() * 500);
      httpTimer = window.setTimeout(async () => {
        if (isDisposed) return;
        if (!socketRef.current?.connected) {
          await syncViaHttp();
        }
        scheduleNextHttpPoll();
      }, httpBackoffMs + jitter);
    };

    syncViaHttp();
    scheduleNextHttpPoll();

    const isVercelDeployment =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.vercel.app') &&
      !API_BASE_URL;

    if (isVercelDeployment) {
      socketRef.current = null;
      setConnectionTransport('http');
      triggerManualResyncRef.current = () => {
        void syncViaHttp();
      };
      return () => {
        isDisposed = true;
        clearBurstTimers();
        if (httpTimer !== null) window.clearTimeout(httpTimer);
      };
    }

    const socket = io(API_BASE_URL || undefined, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.4,
      timeout: 15000,
    });
    socketRef.current = socket;

    const updateSocketTransport = () => {
      const name = socket.io.engine?.transport?.name;
      if (name === 'websocket') setConnectionTransport('websocket');
      else if (name === 'polling') setConnectionTransport('polling');
    };

    const joinCurrentRoom = () => {
      socket.emit(
        'room:join',
        {
          code: roomCode,
          clientId: getClientId(),
          password: getStoredHostPassword(),
          hostToken: getStoredHostToken(),
          displayName: listenerNameRef.current || null,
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
      httpBackoffMs = 2500;
      if (hasConnectedOnce) {
        recordReconnect();
      }
      hasConnectedOnce = true;

      updateSocketTransport();
      socket.io.engine?.on('upgrade', () => {
        updateSocketTransport();
      });

      joinCurrentRoom();
      emitClockBurst(socket);
    });

    socket.on('disconnect', () => {
      if (isDisposed) return;
      setConnectionTransport('http');
      setConnStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'disconnected' : 'reconnecting'
      );
    });

    socket.on('connect_error', () => {
      if (isDisposed) return;
      setConnStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'disconnected' : 'reconnecting'
      );
    });

    socket.io.on('reconnect_attempt', () => {
      if (!isDisposed) {
        setConnStatus('reconnecting');
      }
    });

    socket.on('clock:pong', (payload: { clientSentAt: number; serverNow: number }) => {
      recordClockOffsetSample(payload.clientSentAt, payload.serverNow);
    });

    socket.on(
      'room:listeners',
      (payload: {
        code: string;
        listenerCount: number;
        hostOnline?: boolean;
        listeners?: RoomListener[];
      }) => {
        if (payload.code === roomCode) {
          setListenerCount(payload.listenerCount);
          if (Array.isArray(payload.listeners)) {
            setListeners(payload.listeners);
          }
          if (typeof payload.hostOnline === 'boolean') {
            setHostOnline(payload.hostOnline);
          }
        }
      }
    );

    socket.on('room:state', (incoming: RoomPlaybackState) => {
      applyIncomingRoomState(incoming, false);
    });

    socket.on('room:pulse', (pulse: RoomPulseEvent) => {
      if (pulse.code !== roomCode) return;
      setRecentPulses((prev) => [...prev.slice(-6), pulse]);
      window.setTimeout(() => {
        setRecentPulses((prev) => prev.filter((p) => p.id !== pulse.id));
      }, 5200);
    });

    const handleOnline = () => {
      setConnStatus('reconnecting');
      if (!socket.connected) {
        socket.connect();
      } else {
        emitClockBurst(socket);
        joinCurrentRoom();
      }
      void syncViaHttp();
    };

    const handleOffline = () => {
      setConnStatus('disconnected');
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && !isDisposed) {
        if (socket.connected) {
          emitClockBurst(socket);
          joinCurrentRoom();
        } else {
          socket.connect();
          void syncViaHttp();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    triggerManualResyncRef.current = () => {
      if (socket.connected) {
        emitClockBurst(socket);
        joinCurrentRoom();
      } else {
        socket.connect();
        void syncViaHttp();
      }
      if (roomStateRef.current) {
        applyPlaybackStateToEngines(roomStateRef.current, false, true);
      }
    };

    const pingInterval = window.setInterval(() => {
      if (socket.connected && !document.hidden) {
        socket.emit('clock:ping', { clientSentAt: Date.now() });
      }
    }, 10000);

    return () => {
      isDisposed = true;
      clearBurstTimers();
      if (httpTimer !== null) window.clearTimeout(httpTimer);
      window.clearInterval(pingInterval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      socket.disconnect();
    };
  }, [
    roomCode,
    applyIncomingRoomState,
    applyPlaybackStateToEngines,
    recordClockOffsetSample,
    setConnectionTransport,
    recordReconnect,
  ]);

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
          displayName: asHost ? null : listenerNameRef.current || null,
        },
        (res?: { ok?: boolean; state?: RoomPlaybackState }) => {
          if (res?.ok && res.state) {
            setListenerCount(res.state.listenerCount ?? 0);
            if (Array.isArray(res.state.listeners)) {
              setListeners(res.state.listeners);
            }
            if (typeof res.state.hostOnline === 'boolean') {
              setHostOnline(res.state.hostOnline);
            }
          }
        }
      );
    },
    [roomCode]
  );

  // Global Ctrl+K / Cmd+K quick command palette (instant, no animation)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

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
    const cleanedName = stripEmoji(newPlaylistName);
    if (!cleanedName) return;
    try {
      const { playlist } = await api.createPlaylist({
        name: cleanedName,
        profileId: activeProfileId,
      });
      setNewPlaylistName('');
      setNewPlaylistEmojiHint(false);
      setCreatingPlaylist(false);
      await refreshCatalog();
      setSelectedPlaylistId(playlist.id);
      setViewMode('playlist');
      toast(`Playlist "${stripEmoji(playlist.name)}" criada.`, 'success');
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
    const cleanedName = stripEmoji(quickProfileName);
    if (!cleanedName) return;
    setCreatingQuickProfile(true);
    setAuthError(null);
    try {
      const { profile } = await api.createProfile({
        name: cleanedName,
        avatar: quickProfileAvatar || 'crown',
        color: '#ffffff',
      });
      setQuickProfileName('');
      await handleProfilesChanged();
      handleCompleteHostProfileSelection(profile.id);
      toast(`Perfil "${stripEmoji(profile.name)}" criado.`, 'success');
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

      {/* Top Navigation & Live Room Bar (single-line fit 1024px–1440px+) */}
      <header className="sticky top-0 z-30 border-b border-border-default bg-bg-base/85 px-3 xl:px-6 py-2.5">
        <div className="flex items-center justify-between gap-2 xl:gap-3 flex-nowrap">
          <button
            type="button"
            onClick={() => setViewMode(isHost ? 'scenes' : 'listener')}
            className="flex items-center gap-2.5 text-left group rounded-sharp pr-1 shrink-0 whitespace-nowrap"
            aria-label="Ir para a tela principal do Ambiência"
          >
            <WalrusLogo size={32} className="ui-transition group-hover:border-border-strong" />
            <span className="font-display text-lg uppercase text-ink-primary leading-none whitespace-nowrap">
              Ambiência
            </span>
          </button>

          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-1 rounded-sharp bg-bg-surface p-1 border border-border-default shrink-0"
          >
            {(
              isHost
                ? ([
                    { id: 'scenes', label: 'Cenas', Icon: Sparkles },
                    { id: 'playlist', label: 'Playlists', Icon: ListMusic },
                    { id: 'library', label: 'Biblioteca', Icon: Library },
                    { id: 'listener', label: 'Ouvinte', Icon: Headphones },
                  ] as const)
                : ([{ id: 'listener', label: 'Ouvinte', Icon: Headphones }] as const)
            ).map(({ id, label, Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    uiSounds.tap();
                    setViewMode(id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative whitespace-nowrap flex items-center gap-1.5 rounded-sharp px-2.5 xl:px-3 py-1.5 text-xs uppercase font-medium ui-transition ${
                    active
                      ? 'text-accent-ink font-semibold'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={shouldReduceMotion ? undefined : 'main-nav-pill'}
                      transition={{ type: 'spring', duration: 0.3, bounce: 0.1 }}
                      className="absolute inset-0 rounded-sharp bg-accent"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={1.5} aria-hidden="true" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="btn-outline px-2 py-1.5 text-xs whitespace-nowrap shrink-0"
              title="Busca rápida de cenas, playlists e comandos (Ctrl+K)"
              aria-label="Abrir busca rápida (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden 2xl:inline text-ink-dim">Ctrl+K</span>
            </button>

            <button
              type="button"
              onClick={() => {
                uiSounds.tap();
                setTelemetryOpen(true);
              }}
              aria-label="Abrir painel de conectividade e telemetria da sala"
              title={`Estabilidade ${telemetry.stabilityScore}% · ${telemetry.rttMs} ms (clique para abrir o gráfico de latência)`}
              className={`ui-transition inline-flex items-center gap-1.5 rounded-sharp px-2.5 py-1.5 text-xs border whitespace-nowrap shrink-0 bg-bg-surface text-ink-primary hover:border-border-strong ${
                connStatus === 'connected'
                  ? 'border-border-default'
                  : 'border-dashed border-border-strong'
              }`}
            >
              {connStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 shrink-0 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
              ) : connStatus === 'reconnecting' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 shrink-0 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span className="hidden xl:inline tabular-nums">
                {connStatus === 'connected'
                  ? telemetry.rttMs > 0
                    ? `${telemetry.rttMs} ms`
                    : 'Sincronizado'
                  : connStatus === 'reconnecting'
                  ? 'Reconectando…'
                  : 'Offline'}
              </span>
            </button>

            <ConnectedListenersPopover
              listenerCount={listenerCount}
              listeners={listeners}
              hostOnline={hostOnline}
              isHost={isHost}
            />

            <div className="flex items-center rounded-sharp border border-border-default bg-bg-surface overflow-hidden shrink-0">
              <span
                className="px-2.5 py-1.5 text-xs font-semibold text-ink-primary whitespace-nowrap"
                title={`Link da sala: /sala/${roomCode}`}
              >
                {roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="ui-transition border-l border-border-default px-2.5 py-1.5 text-xs text-ink-primary hover:bg-accent hover:text-accent-ink flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Copiar link para ouvintes"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    <span className="hidden xl:inline">Compartilhar</span>
                  </>
                )}
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={handleCreateNewRoom}
                className="btn-outline px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0"
                title="Gerar nova sala com código curto"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden xl:inline">Nova sala</span>
              </button>
            )}

            {isHost && activeProfile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="btn-outline px-2 xl:px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0"
                title={`Perfil ativo: ${stripEmoji(activeProfile.name)} (clique para trocar ou criar perfis de mestre)`}
              >
                <ProfileIcon value={activeProfile.avatar} className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline max-w-[116px] truncate">
                  {stripEmoji(activeProfile.name)}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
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
              className={`ui-transition inline-flex items-center gap-1.5 rounded-sharp px-3 py-1.5 text-xs uppercase font-semibold border whitespace-nowrap shrink-0 ${
                isHost
                  ? 'border-accent bg-accent text-accent-ink hover:opacity-85'
                  : 'border-border-default bg-bg-surface text-ink-primary hover:border-border-strong hover:bg-bg-surface-2'
              }`}
              title={
                isHost
                  ? 'Modo Anfitrião ativo (clique para simular visão de Ouvinte)'
                  : 'Autenticar como Anfitrião (Mestre)'
              }
            >
              {isHost ? (
                <>
                  <Unlock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>Mestre</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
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
          className="relative z-20 border-b border-dashed border-border-strong bg-bg-surface px-6 py-2.5 text-xs text-ink-primary flex items-center justify-center gap-2.5"
        >
          <RefreshCw
            className="w-3.5 h-3.5 animate-spin text-ink-primary shrink-0"
            strokeWidth={1.5}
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
          className="relative z-20 border-b border-dashed border-border-strong bg-bg-surface px-6 py-2.5 text-xs text-ink-primary flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-ink-primary shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{stripEmoji(ytErrorNotice)}</span>
          </div>
          <button
            type="button"
            onClick={() => setYtErrorNotice(null)}
            aria-label="Dispensar aviso do YouTube"
            className="ui-transition p-1 rounded-sharp text-ink-muted hover:text-ink-primary"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Middle Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative z-10">
        {isHost && (
          <aside className="w-72 xl:w-80 bg-bg-base/85 border-r border-border-default p-5 pb-32 overflow-y-auto space-y-6 shrink-0 h-full">
            {activeProfile && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="ui-card ui-card-interactive w-full text-left p-3.5 flex items-center justify-between gap-2.5"
                title="Trocar ou gerenciar perfis de mestre"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center shrink-0 text-ink-primary">
                    <ProfileIcon value={activeProfile.avatar} className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 block">
                    <span className="block text-xs text-ink-dim">
                      Perfil do mestre
                    </span>
                    <span className="block text-sm font-semibold text-ink-primary truncate">
                      {stripEmoji(activeProfile.name)}
                    </span>
                  </span>
                </span>
                <span className="text-xs px-2 py-1 rounded-sharp border border-border-default text-ink-muted shrink-0">
                  Trocar
                </span>
              </button>
            )}

            {/* Playlists Section */}
            <div className="divider-dotted pt-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                  <ListMusic className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                  <span>Playlists ({playlists.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setCreatingPlaylist(!creatingPlaylist)}
                  className="btn-outline px-2.5 py-1 text-xs uppercase"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Nova
                </button>
              </div>

              {creatingPlaylist && (
                <form onSubmit={handleCreatePlaylist} className="mb-3 space-y-1.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      aria-label="Nome da nova playlist"
                      value={newPlaylistName}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (containsEmoji(raw)) {
                          setNewPlaylistEmojiHint(true);
                          setNewPlaylistName(stripEmojiInput(raw));
                        } else {
                          setNewPlaylistName(raw);
                        }
                      }}
                      placeholder="Nome da playlist..."
                      className="flex-1 rounded-sharp border border-border-default bg-bg-surface px-3 py-1.5 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="btn-primary px-3 py-1.5 text-xs uppercase"
                    >
                      Criar
                    </button>
                  </div>
                  {newPlaylistEmojiHint && (
                    <p className="text-xs text-ink-dim">
                      Emojis não são suportados e foram removidos.
                    </p>
                  )}
                </form>
              )}

              <div className="space-y-1.5">
                {playlists.length === 0 && (
                  <div className="rounded-sharp border border-dashed border-border-default bg-bg-surface px-3 py-5 text-center space-y-2">
                    <p className="text-xs text-ink-muted">
                      Nenhuma playlist neste perfil ainda.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCreatingPlaylist(true)}
                      className="btn-link text-xs"
                    >
                      Criar primeira playlist
                    </button>
                  </div>
                )}
                {playlists.map((pl) => {
                  const isPlayingPl = roomState?.activePlaylistId === pl.id;
                  const isSelected = viewMode === 'playlist' && activePlaylist?.id === pl.id;
                  const safeName = stripEmoji(pl.name) || 'Playlist';

                  return (
                    <div
                      key={pl.id}
                      className={`ui-transition rounded-sharp border px-3 py-2.5 flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-accent bg-accent text-accent-ink'
                          : isPlayingPl
                          ? 'border-border-strong bg-bg-surface-2 text-ink-primary'
                          : 'border-border-default bg-bg-surface hover:bg-bg-surface-2 text-ink-primary'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlaylistId(pl.id);
                          setViewMode('playlist');
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="block text-xs font-semibold truncate">
                          {safeName}
                        </span>
                        <span
                          className={`block text-xs tabular-nums mt-0.5 ${
                            isSelected ? 'text-accent-ink/75' : 'text-ink-dim'
                          }`}
                        >
                          {pl.tracks.length} {pl.tracks.length === 1 ? 'faixa' : 'faixas'}
                          {isPlayingPl ? ' · no ar' : ''}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          ensureHostAudioUnlocked();
                          sendHostCommand('set_playlist', { playlistId: pl.id });
                        }}
                        aria-label={`Tocar playlist ${safeName} na sala`}
                        className={`ui-transition w-7 h-7 rounded-sharp border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-accent-ink/30 text-accent-ink hover:bg-black/10'
                            : 'border-border-default bg-bg-base text-ink-muted hover:text-ink-primary hover:border-border-strong'
                        }`}
                        title="Tocar esta playlist na sala"
                      >
                        <Play className="w-3.5 h-3.5 ml-0.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Ambient Sound Layer Mixer (supports ALL library tracks: MP3 + YouTube in loop) */}
            <div className="divider-dotted pt-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sidebar-ambient-select"
                  className="text-xs font-semibold text-ink-muted flex items-center gap-1.5 whitespace-nowrap"
                >
                  <CloudRain className="w-3.5 h-3.5 text-ink-primary shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>Camada ambiente</span>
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
                  className={`ui-transition px-2.5 py-0.5 rounded-sharp border text-xs font-semibold shrink-0 ${
                    roomState?.ambientIsPlaying
                      ? 'bg-accent text-accent-ink border-accent'
                      : 'bg-bg-surface text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary disabled:opacity-40'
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
                className="w-full rounded-sharp border border-border-default bg-bg-surface px-3 py-2 text-xs text-ink-primary focus:border-border-strong"
              >
                <option value="">Nenhum som ambiente</option>
                {tracks.some((t) => t.isAmbient) && (
                  <optgroup label="Sons ambiente">
                    {tracks
                      .filter((t) => t.isAmbient)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {stripEmoji(t.title)} ({t.sourceType === 'youtube' ? 'YT' : 'MP3'})
                        </option>
                      ))}
                  </optgroup>
                )}
                {tracks.some((t) => !t.isAmbient && t.sourceType === 'youtube') && (
                  <optgroup label="Biblioteca · YouTube">
                    {tracks
                      .filter((t) => !t.isAmbient && t.sourceType === 'youtube')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {stripEmoji(t.title)}
                        </option>
                      ))}
                  </optgroup>
                )}
                {tracks.some((t) => !t.isAmbient && t.sourceType === 'mp3') && (
                  <optgroup label="Biblioteca · Áudio local">
                    {tracks
                      .filter((t) => !t.isAmbient && t.sourceType === 'mp3')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {stripEmoji(t.title)}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                onClick={() => setAmbientPickerOpen((v) => !v)}
                aria-expanded={ambientPickerOpen}
                className="btn-outline w-full justify-center py-1.5 text-xs"
                title="Buscar qualquer música da biblioteca para a camada ambiente"
              >
                <Library className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>{ambientPickerOpen ? 'Fechar busca da biblioteca' : 'Escolher música da biblioteca'}</span>
              </button>

              {ambientPickerOpen && (
                <div className="rounded-sharp border border-border-default bg-bg-surface p-2.5 space-y-2">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-ink-dim absolute left-2.5 top-1/2 -translate-y-1/2"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      aria-label="Filtrar músicas da biblioteca para camada ambiente"
                      value={ambientSearch}
                      onChange={(e) => setAmbientSearch(e.target.value)}
                      placeholder="Buscar música da biblioteca…"
                      className="w-full rounded-sharp border border-border-default bg-bg-base pl-8 pr-2.5 py-1.5 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-border-default rounded-sharp border border-border-default bg-bg-base">
                    {tracks
                      .filter((t) => {
                        const q = ambientSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          stripEmoji(t.title).toLowerCase().includes(q) ||
                          t.tags.some((tg) => stripEmoji(tg).toLowerCase().includes(q))
                        );
                      })
                      .slice(0, 40)
                      .map((t) => {
                        const isCurrentAmb = roomState?.ambientTrack?.id === t.id;
                        const safeTitle = stripEmoji(t.title) || 'Faixa';
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              ensureHostAudioUnlocked();
                              sendHostCommand('set_ambient', {
                                ambientTrackId: t.id,
                                ambientIsPlaying: true,
                              });
                              setAmbientPickerOpen(false);
                              setAmbientSearch('');
                              toast(`"${safeTitle}" definida na camada ambiente.`, 'success');
                            }}
                            className={`ui-transition w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 text-xs ${
                              isCurrentAmb
                                ? 'bg-accent text-accent-ink font-semibold'
                                : 'text-ink-primary hover:bg-bg-surface-2'
                            }`}
                          >
                            <span className="truncate">{safeTitle}</span>
                            <span
                              className={`shrink-0 text-xs ${
                                isCurrentAmb ? 'text-accent-ink/80' : 'text-ink-dim'
                              }`}
                            >
                              {t.sourceType === 'youtube' ? 'YT' : 'MP3'}
                            </span>
                          </button>
                        );
                      })}
                    {tracks.length === 0 && (
                      <p className="px-3 py-4 text-center text-xs text-ink-dim">
                        Nenhuma música na biblioteca.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <label htmlFor="sidebar-ambient-vol">Volume ambiente</label>
                  <span className="tabular-nums text-ink-primary">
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

            {/* Crossfade Configuration */}
            <div className="divider-dotted pt-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sidebar-crossfade-range"
                  className="text-xs font-semibold text-ink-muted flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                  <span>Crossfade MP3</span>
                </label>
                <span className="text-xs tabular-nums font-semibold text-ink-primary">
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
              <p className="text-xs text-ink-dim leading-relaxed">
                Transição suave entre faixas e cenas de áudio direto.
              </p>
            </div>
          </aside>
        )}

        <main className="flex-1 min-w-0 overflow-y-auto p-8 max-w-6xl mx-auto w-full pb-32">
          {loadingCatalog && isHost ? (
            <div className="flex flex-col items-center justify-center py-24 text-ink-muted gap-3">
              <RefreshCw
                className="w-7 h-7 animate-spin text-ink-primary"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-ink-primary">
                {wakingServer
                  ? 'Acordando servidor gratuito…'
                  : 'Carregando estúdio Ambiência...'}
              </p>
            </div>
          ) : viewMode === 'scenes' && isHost ? (
            <SceneGridView
              roomCode={roomCode}
              scenes={scenes}
              playlists={playlists}
              tracks={tracks}
              roomState={roomState}
              activePlaylist={activePlaylist}
              isCrossfading={isCrossfading}
              recentPulses={recentPulses}
              onCopyShareLink={handleCopyShareLink}
              onOpenCommandPalette={() => setCommandOpen(true)}
              onOpenTelemetry={() => setTelemetryOpen(true)}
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
              <div className="rounded-sharp border border-dashed border-border-default bg-bg-surface p-12 text-center space-y-4">
                <ListMusic
                  className="w-8 h-8 text-ink-muted mx-auto"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <h1 className="font-display text-2xl uppercase tracking-wide text-ink-primary">
                  Nenhuma playlist no perfil {stripEmoji(activeProfile?.name) || 'atual'}
                </h1>
                <p className="text-sm text-ink-muted max-w-md mx-auto">
                  Cada mestre possui suas próprias playlists separadas. Crie sua primeira playlist agora ou importe uma playlist do YouTube na Biblioteca.
                </p>
                <button
                  type="button"
                  onClick={() => setCreatingPlaylist(true)}
                  className="btn-primary px-5 py-2.5 text-xs uppercase"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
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
              activeAmbientTrackId={roomState?.ambientTrack?.id || null}
              onPlayTrack={(track) => {
                ensureHostAudioUnlocked();
                sendHostCommand('set_track', { trackId: track.id });
              }}
              onSetAmbientTrack={(track) => {
                ensureHostAudioUnlocked();
                const isSame = roomState?.ambientTrack?.id === track.id;
                sendHostCommand('set_ambient', {
                  ambientTrackId: track.id,
                  ambientIsPlaying: isSame ? !roomState?.ambientIsPlaying : true,
                });
                toast(
                  isSame && roomState?.ambientIsPlaying
                    ? `Camada ambiente pausada.`
                    : `"${stripEmoji(track.title)}" definida na camada ambiente.`,
                  'success'
                );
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
              localAmbientVolume={localAmbientVolume}
              onAmbientVolumeChange={(v) => {
                setLocalMuted(false);
                setLocalAmbientVolume(v);
                setStoredLocalAmbientVolume(v);
              }}
              onResetVolumes={() => {
                setLocalMuted(false);
                setLocalVolume(1);
                setLocalAmbientVolume(1);
                setStoredLocalMusicVolume(1);
                setStoredLocalAmbientVolume(1);
              }}
              listenerName={listenerName}
              onListenerNameChange={handleListenerNameChange}
              connStatus={connStatus}
              telemetry={telemetry}
              recentPulses={recentPulses}
              onSendPulse={handleSendRoomPulse}
              onOpenTelemetry={() => setTelemetryOpen(true)}
              onForceResync={() => {
                triggerManualResyncRef.current();
                toast('Sincronização de áudio reforçada.', 'success');
              }}
              joinCodeInput={joinCodeInput}
              onJoinCodeInputChange={setJoinCodeInput}
              onSwitchRoom={handleSwitchRoom}
              onUnlockAudio={handleUnlockListenerAudio}
              onToggleMute={() => setLocalMuted((m) => !m)}
              onVolumeChange={(v) => {
                setLocalMuted(false);
                setLocalVolume(v);
                setStoredLocalMusicVolume(v);
              }}
            />
          )}
        </main>

        {/* Coluna dedicada a direita para Players YouTube (principal e/ou ambiente, sem sobrepor conteudo) */}
        {(() => {
          const mainYtActive = roomState?.currentTrack?.sourceType === 'youtube';
          const ambientYtActive =
            roomState?.ambientTrack?.sourceType === 'youtube' &&
            Boolean(roomState?.ambientIsPlaying);
          const dockVisible = listenerUnlocked && (mainYtActive || ambientYtActive);

          return (
            <aside
              aria-label="Players embutidos do YouTube"
              aria-hidden={!dockVisible}
              className={`shrink-0 overflow-y-auto bg-bg-base/90 transition-opacity duration-200 ${
                dockVisible
                  ? 'w-[240px] border-l border-border-default p-5 pb-32 flex flex-col justify-end gap-5 opacity-100 pointer-events-auto'
                  : 'w-0 h-0 p-0 border-0 overflow-hidden opacity-0 pointer-events-none'
              }`}
            >
              <YouTubeEmbedPlayer
                ref={ytPlayerRef}
                inline
                label="Player YouTube"
                active={Boolean(mainYtActive)}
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

              <YouTubeEmbedPlayer
                ref={ambientYtPlayerRef}
                inline
                label="Ambiente YouTube (loop)"
                active={Boolean(ambientYtActive)}
                unlocked={listenerUnlocked}
                onEnded={() => {
                  const st = roomStateRef.current;
                  if (st?.ambientIsPlaying && st.ambientTrack?.youtubeId) {
                    ambientYtPlayerRef.current?.loadVideo(st.ambientTrack.youtubeId, 0, true);
                  }
                }}
                onDurationChange={() => {}}
                onError={(_code, msg) => {
                  setYtErrorNotice(`Aviso na camada ambiente (YouTube): ${msg}`);
                }}
                onAutoplayBlocked={() => {
                  if (!isHostRef.current) {
                    handleAutoplayBlocked();
                  }
                }}
              />
            </aside>
          );
        })()}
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
          setStoredLocalMusicVolume(v);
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
        ambientTracks={tracks}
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

      {/* Board UI: Painel lateral de conectividade, grafico de latencia e sons tateis */}
      <ConnectionBoardDrawer
        open={telemetryOpen}
        onClose={() => setTelemetryOpen(false)}
        connStatus={connStatus}
        telemetry={telemetry}
        roomCode={roomCode}
        hostOnline={hostOnline}
        listenerCount={listenerCount}
        listeners={listeners}
        onForceResync={() => {
          triggerManualResyncRef.current();
          toast('Áudio e relógio ressincronizados.', 'success');
        }}
        onPingNow={handlePingNow}
      />

      {/* Mobbin / Emil Kowalski: Busca rapida instantanea (Ctrl+K, sem animacao) */}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        isHost={isHost}
        scenes={scenes}
        playlists={playlists}
        tracks={tracks}
        onTriggerScene={(sceneId) => {
          ensureHostAudioUnlocked();
          sendHostCommand('trigger_scene', { sceneId });
        }}
        onSelectPlaylist={(playlistId) => {
          setSelectedPlaylistId(playlistId);
          setViewMode('playlist');
        }}
        onSelectTrack={(trackId) => {
          ensureHostAudioUnlocked();
          sendHostCommand('set_track', { trackId });
        }}
        onCopyShareLink={handleCopyShareLink}
        onOpenTelemetry={() => setTelemetryOpen(true)}
        onCreateScene={() => {
          setEditingScene(null);
          setSceneModalOpen(true);
        }}
        onOpenProfiles={() => setProfileModalOpen(true)}
        onToggleListenerView={() => setViewMode('listener')}
      />
    </div>
  );
};

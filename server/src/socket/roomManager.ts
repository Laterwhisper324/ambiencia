import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import { Redis } from '@upstash/redis';
import {
  db,
  getPlaylistById,
  getSceneById,
  getTrackById,
  notifyDbChanged,
} from '../db/database';
import { isValidHostAuth } from '../middleware/auth';
import type {
  ActiveSceneSummary,
  RepeatMode,
  RoomListener,
  RoomPlaybackState,
  Track,
} from '../types';

let redisClient: Redis | null = null;
let redisInitialized = false;

const REDIS_KEY_PREFIX = process.env.REDIS_KEY_PREFIX || '';
const REDIS_ROOM_TTL_SEC = 24 * 60 * 60; // 24 hours TTL for room snapshots in Redis
const ACTIVE_ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours idle eviction from RAM
const HTTP_CLIENT_TTL_MS = 15 * 1000; // 15 seconds HTTP heartbeat window
const PRESENCE_SWEEP_INTERVAL_MS = 5 * 1000; // 5 seconds periodic sweep
const SOCKET_CMD_WINDOW_MS = 5 * 1000;
const SOCKET_CMD_MAX_IN_WINDOW = 45; // allows smooth volume/seek drags while blocking spam
const DISPLAY_NAME_MAX_LEN = 32;
const FORBIDDEN_NAME_CHARS_RE =
  /\p{Extended_Pictographic}|[\uFE0F\u200D\u2713\u2715\u2714\u2716\u2605\u2606\u25B6\u23F8\u23ED\u266A\u266B\u25CF\u25C0\u2192\u26A0\u2764]/gu;

export function sanitizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(FORBIDDEN_NAME_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DISPLAY_NAME_MAX_LEN)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function presenceListenersKey(listeners: RoomListener[]): string {
  return listeners.map((l) => `${l.id}:${l.name ?? ''}`).join('|');
}

function redisRoomKey(code: string): string {
  return `${REDIS_KEY_PREFIX}room:${code}`;
}

function redisRoomTokenKey(code: string): string {
  return `${REDIS_KEY_PREFIX}room_token:${code}`;
}

export function getRedisClient(): Redis | null {
  if (redisInitialized) return redisClient;
  redisInitialized = true;
  try {
    const hasEnv = Boolean(
      (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
        (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
    );
    if (hasEnv) {
      redisClient = Redis.fromEnv();
      console.log('[Redis] Conexão com Upstash Redis/Vercel KV ativada com sucesso!');
    }
  } catch (err) {
    console.warn('[Redis] Aviso ao inicializar Redis:', err);
  }
  return redisClient;
}

interface SocketPresenceEntry {
  isHost: boolean;
  clientId?: string;
  displayName: string | null;
  joinedAt: number;
}

interface HttpPresenceEntry {
  lastSeen: number;
  isHost: boolean;
  displayName: string | null;
  joinedAt: number;
}

export interface RoomPresence {
  listenerCount: number;
  hostOnline: boolean;
  listeners: RoomListener[];
}

const activeRooms = new Map<string, RoomPlaybackState>();
const roomLastActivity = new Map<string, number>();
const roomSockets = new Map<string, Map<string, SocketPresenceEntry>>();
const roomHttpClients = new Map<string, Map<string, HttpPresenceEntry>>();
const roomLastBroadcastPresence = new Map<string, RoomPresence>();
const roomAdvanceTimers = new Map<string, ReturnType<typeof setTimeout>>();
let ioInstance: Server | null = null;
let presenceSweepTimer: ReturnType<typeof setInterval> | null = null;

export interface HostCommandPayload {
  code?: string;
  password?: string;
  hostToken?: string;
  clientId?: string;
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
    | 'sync_heartbeat';
  positionSec?: number;
  durationSec?: number;
  trackId?: string;
  playlistId?: string;
  startIndex?: number;
  sceneId?: string;
  volume?: number;
  shuffle?: boolean;
  repeatMode?: RepeatMode;
  crossfadeSec?: number;
  ambientTrackId?: string | null;
  ambientIsPlaying?: boolean;
  ambientVolume?: number;
}

export function buildActiveSceneSummary(sceneId: string | null): ActiveSceneSummary | null {
  if (!sceneId) return null;
  const scene = getSceneById(sceneId);
  if (!scene) return null;
  return {
    id: scene.id,
    name: scene.name,
    emoji: scene.emoji,
    color: scene.color,
  };
}

/**
 * Computes deduplicated presence for a room:
 * - `hostOnline`: true if any active socket or fresh HTTP client is authenticated as host.
 * - `listenerCount`: count of non-host active sockets + fresh non-host HTTP clients not already connected via socket.
 * The host is NEVER counted inside `listenerCount`.
 */
export function computeRoomPresence(code: string, now = Date.now()): RoomPresence {
  const upperCode = code.trim().toUpperCase();
  const socketMap = roomSockets.get(upperCode);
  const httpMap = roomHttpClients.get(upperCode);

  let hostOnline = false;
  const listeners: RoomListener[] = [];
  const connectedSocketClientIds = new Set<string>();

  if (socketMap) {
    for (const [socketId, meta] of socketMap.entries()) {
      if (meta.clientId) connectedSocketClientIds.add(meta.clientId);
      if (meta.isHost) {
        hostOnline = true;
      } else {
        listeners.push({
          id: meta.clientId || socketId,
          name: meta.displayName,
          joinedAt: meta.joinedAt,
        });
      }
    }
  }

  if (httpMap) {
    for (const [cid, entry] of httpMap.entries()) {
      if (now - entry.lastSeen > HTTP_CLIENT_TTL_MS) {
        httpMap.delete(cid);
        continue;
      }
      if (connectedSocketClientIds.has(cid)) {
        // Already tracked via live WebSocket — remove duplicate HTTP entry
        httpMap.delete(cid);
        continue;
      }
      if (entry.isHost) {
        hostOnline = true;
      } else {
        listeners.push({
          id: cid,
          name: entry.displayName,
          joinedAt: entry.joinedAt,
        });
      }
    }
    if (httpMap.size === 0) {
      roomHttpClients.delete(upperCode);
    }
  }

  listeners.sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));

  return { listenerCount: listeners.length, hostOnline, listeners };
}

function broadcastPresenceIfChanged(code: string, force = false): RoomPresence {
  const upperCode = code.trim().toUpperCase();
  const presence = computeRoomPresence(upperCode);
  const prev = roomLastBroadcastPresence.get(upperCode);

  const state = activeRooms.get(upperCode);
  if (state) {
    state.listenerCount = presence.listenerCount;
    state.hostOnline = presence.hostOnline;
    state.listeners = presence.listeners;
  }

  const changed =
    force ||
    !prev ||
    prev.listenerCount !== presence.listenerCount ||
    prev.hostOnline !== presence.hostOnline ||
    presenceListenersKey(prev.listeners) !== presenceListenersKey(presence.listeners);

  if (changed) {
    roomLastBroadcastPresence.set(upperCode, presence);
    if (ioInstance) {
      ioInstance.to(upperCode).emit('room:listeners', {
        code: upperCode,
        listenerCount: presence.listenerCount,
        hostOnline: presence.hostOnline,
        listeners: presence.listeners,
      });
    }
  }

  return presence;
}

export function touchRoomClient(
  code: string,
  clientId?: string,
  isHost = false,
  displayName?: string | null
): RoomPresence {
  const upperCode = code.trim().toUpperCase();
  const now = Date.now();
  roomLastActivity.set(upperCode, now);

  if (clientId && clientId.trim()) {
    const cleanId = clientId.trim();
    const hasNameUpdate = displayName !== undefined;
    const cleanName = hasNameUpdate ? sanitizeDisplayName(displayName) : null;

    // Only register HTTP presence if this clientId is not already connected via WebSocket
    const socketMap = roomSockets.get(upperCode);
    let hasLiveSocket = false;
    if (socketMap) {
      for (const meta of socketMap.values()) {
        if (meta.clientId === cleanId) {
          hasLiveSocket = true;
          if (hasNameUpdate) {
            meta.displayName = cleanName;
          }
          break;
        }
      }
    }
    if (!hasLiveSocket) {
      if (!roomHttpClients.has(upperCode)) {
        roomHttpClients.set(upperCode, new Map());
      }
      const existing = roomHttpClients.get(upperCode)!.get(cleanId);
      roomHttpClients.get(upperCode)!.set(cleanId, {
        lastSeen: now,
        isHost,
        displayName: hasNameUpdate ? cleanName : existing?.displayName ?? null,
        joinedAt: existing?.joinedAt ?? now,
      });
    }
  }

  return broadcastPresenceIfChanged(upperCode);
}

function startPresenceAndEvictionSweep(): void {
  if (presenceSweepTimer) return;
  presenceSweepTimer = setInterval(() => {
    const now = Date.now();

    // 1. Sweep expired HTTP clients and re-broadcast changed listener counts
    const roomsToCheck = new Set<string>([
      ...roomHttpClients.keys(),
      ...roomLastBroadcastPresence.keys(),
    ]);
    for (const code of roomsToCheck) {
      const presence = broadcastPresenceIfChanged(code);
      const hasSockets = (roomSockets.get(code)?.size || 0) > 0;
      const hasHttp = (roomHttpClients.get(code)?.size || 0) > 0;
      if (!hasSockets && !hasHttp && !presence.hostOnline && presence.listenerCount === 0) {
        roomLastBroadcastPresence.delete(code);
      }
    }

    // 2. Evict long-idle rooms from in-memory activeRooms Map (never evict rooms with active listeners or playing timers)
    for (const [code, state] of activeRooms.entries()) {
      const hasSockets = (roomSockets.get(code)?.size || 0) > 0;
      const hasHttp = (roomHttpClients.get(code)?.size || 0) > 0;
      const lastAct = roomLastActivity.get(code) ?? state.updatedAt ?? 0;
      if (!hasSockets && !hasHttp && now - lastAct > ACTIVE_ROOM_IDLE_TTL_MS) {
        clearRoomAutoAdvanceTimer(code);
        activeRooms.delete(code);
        roomLastActivity.delete(code);
      }
    }
  }, PRESENCE_SWEEP_INTERVAL_MS);

  // Do not keep Node process alive solely because of the sweep timer (helpful for tests)
  if (typeof presenceSweepTimer.unref === 'function') {
    presenceSweepTimer.unref();
  }
}

function clearRoomAutoAdvanceTimer(code: string): void {
  const upperCode = code.trim().toUpperCase();
  const existing = roomAdvanceTimers.get(upperCode);
  if (existing) {
    clearTimeout(existing);
    roomAdvanceTimers.delete(upperCode);
  }
}

function advanceQueueInPlace(state: RoomPlaybackState, now: number, isAutoAdvance: boolean): boolean {
  if (state.queue.length === 0) return false;

  if (state.repeatMode === 'track' && isAutoAdvance) {
    state.positionSec = 0;
    state.isPlaying = true;
    state.updatedAt = now;
    return true;
  }

  if (state.shuffle && state.queue.length > 1) {
    let nextIdx = state.currentIndex;
    while (nextIdx === state.currentIndex) {
      nextIdx = crypto.randomInt(0, state.queue.length);
    }
    state.currentIndex = nextIdx;
    state.currentTrack = state.queue[nextIdx];
    state.positionSec = 0;
    state.isPlaying = true;
    state.updatedAt = now;
    return true;
  }

  const isLast = state.currentIndex >= state.queue.length - 1;
  if (isLast && state.repeatMode === 'none') {
    state.isPlaying = false;
    state.positionSec = 0;
    state.updatedAt = now;
    return true;
  }

  state.currentIndex = (state.currentIndex + 1) % state.queue.length;
  state.currentTrack = state.queue[state.currentIndex];
  state.positionSec = 0;
  state.isPlaying = true;
  state.updatedAt = now;
  return true;
}

/**
 * Schedules a server-side auto-advance timer whenever a room is playing a track
 * with a known positive durationSec. This keeps the room advancing even if the
 * host disconnects or puts their tab in the background.
 */
export function scheduleRoomAutoAdvance(state: RoomPlaybackState): void {
  const upperCode = state.code.trim().toUpperCase();
  clearRoomAutoAdvanceTimer(upperCode);

  if (!state.isPlaying || !state.currentTrack) return;
  const dur = state.currentTrack.durationSec;
  if (!Number.isFinite(dur) || dur <= 0) return;

  const currentPos = computeCurrentPosition(state);
  const remainingSec = Math.max(0, dur - currentPos);
  // Add a small 450ms cushion so the host's own onEnded/crossfade still leads when online
  const delayMs = Math.max(300, Math.round(remainingSec * 1000) + 450);

  const timer = setTimeout(() => {
    roomAdvanceTimers.delete(upperCode);
    const live = activeRooms.get(upperCode);
    if (!live || !live.isPlaying || !live.currentTrack) return;

    // Verify we are actually at/past the end of the track (guard against stale seek/pause)
    const now = Date.now();
    const livePos = computeCurrentPosition(live, now);
    if (live.currentTrack.durationSec > 0 && livePos < live.currentTrack.durationSec - 0.5) {
      scheduleRoomAutoAdvance(live);
      return;
    }

    const advanced = advanceQueueInPlace(live, now, true);
    if (!advanced) return;

    live.stateVersion = (live.stateVersion || 0) + 1;
    const presence = computeRoomPresence(upperCode, now);
    live.listenerCount = presence.listenerCount;
    live.hostOnline = presence.hostOnline;
    live.listeners = presence.listeners;
    live.activeSceneSummary = buildActiveSceneSummary(live.activeSceneId);

    persistRoomState(live);
    scheduleRoomAutoAdvance(live);

    if (ioInstance) {
      ioInstance.to(upperCode).emit('room:state', {
        ...live,
        positionSec: computeCurrentPosition(live, now),
        updatedAt: now,
        serverNow: now,
      });
    }
  }, delayMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  roomAdvanceTimers.set(upperCode, timer);
}

function generateShortRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    const exists = db.prepare('SELECT code FROM rooms WHERE code = ?').get(code);
    if (!exists && !activeRooms.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export function computeCurrentPosition(state: RoomPlaybackState, now = Date.now()): number {
  if (!state.isPlaying || !state.currentTrack) {
    return state.positionSec;
  }
  const elapsedSec = Math.max(0, (now - state.updatedAt) / 1000);
  const pos = state.positionSec + elapsedSec;
  if (state.currentTrack.durationSec > 0 && pos > state.currentTrack.durationSec) {
    return state.currentTrack.durationSec;
  }
  return pos;
}

function hydrateRoomState(
  upperCode: string,
  rowName: string,
  parsed: Partial<RoomPlaybackState>
): RoomPlaybackState {
  const refreshedTrack = parsed.currentTrack ? getTrackById(parsed.currentTrack.id) : null;
  const refreshedAmbient = parsed.ambientTrack ? getTrackById(parsed.ambientTrack.id) : null;
  const refreshedQueue = Array.isArray(parsed.queue)
    ? parsed.queue
        .map((t) => getTrackById(t.id))
        .filter((t): t is Track => t !== null)
    : [];

  const fallbackPlaylist =
    refreshedQueue.length === 0 && parsed.activePlaylistId
      ? getPlaylistById(parsed.activePlaylistId)
      : null;
  const finalQueue =
    refreshedQueue.length > 0
      ? refreshedQueue
      : fallbackPlaylist?.tracks || parsed.queue || [];

  const activeSceneId = parsed.activeSceneId ?? null;
  const presence = computeRoomPresence(upperCode);
  const now = Date.now();

  return {
    code: upperCode,
    name: rowName || parsed.name || `Sala ${upperCode}`,
    stateVersion: typeof parsed.stateVersion === 'number' && parsed.stateVersion > 0 ? parsed.stateVersion : 1,
    activeSceneId,
    activeSceneSummary: buildActiveSceneSummary(activeSceneId) || parsed.activeSceneSummary || null,
    activePlaylistId: parsed.activePlaylistId ?? null,
    currentTrack: refreshedTrack || parsed.currentTrack || finalQueue[0] || null,
    queue: finalQueue,
    currentIndex: typeof parsed.currentIndex === 'number' ? parsed.currentIndex : 0,
    isPlaying: Boolean(parsed.isPlaying),
    positionSec: typeof parsed.positionSec === 'number' && parsed.positionSec >= 0 ? parsed.positionSec : 0,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : now,
    serverNow: now,
    volume: typeof parsed.volume === 'number' ? parsed.volume : 0.85,
    shuffle: Boolean(parsed.shuffle),
    repeatMode: parsed.repeatMode || 'playlist',
    crossfadeSec: typeof parsed.crossfadeSec === 'number' ? parsed.crossfadeSec : 3,
    ambientTrack: refreshedAmbient || parsed.ambientTrack || null,
    ambientIsPlaying: Boolean(parsed.ambientIsPlaying),
    ambientVolume: typeof parsed.ambientVolume === 'number' ? parsed.ambientVolume : 0.35,
    hostOnline: presence.hostOnline,
    listenerCount: presence.listenerCount,
    listeners: presence.listeners,
  };
}

/**
 * Finds an existing room synchronously in RAM or SQLite WITHOUT creating phantom rooms.
 */
export function findExistingRoomSync(code: string): {
  state: RoomPlaybackState;
  hostToken: string;
} | null {
  const upperCode = code.trim().toUpperCase();
  const row = db
    .prepare('SELECT code, name, host_token, state_json FROM rooms WHERE code = ?')
    .get(upperCode) as
    | { code: string; name: string; host_token: string; state_json: string }
    | undefined;

  if (!row) return null;

  let state = activeRooms.get(upperCode);
  if (!state) {
    try {
      const parsed = JSON.parse(row.state_json) as Partial<RoomPlaybackState>;
      state = hydrateRoomState(upperCode, row.name, parsed);
      activeRooms.set(upperCode, state);
      scheduleRoomAutoAdvance(state);
    } catch {
      return null;
    }
  }

  const presence = computeRoomPresence(upperCode);
  state.listenerCount = presence.listenerCount;
  state.hostOnline = presence.hostOnline;
  state.listeners = presence.listeners;
  state.activeSceneSummary = buildActiveSceneSummary(state.activeSceneId) || state.activeSceneSummary;
  state.serverNow = Date.now();
  roomLastActivity.set(upperCode, Date.now());
  return { state, hostToken: row.host_token };
}

/**
 * Finds an existing room across RAM, Redis, and SQLite WITHOUT auto-creating unknown rooms.
 * Returns null if the room does not exist (caller returns 404).
 */
export async function findRoomState(
  code: string
): Promise<{ state: RoomPlaybackState; hostToken: string } | null> {
  const upperCode = code.trim().toUpperCase();
  const local = findExistingRoomSync(upperCode);
  if (local) return local;

  const redis = getRedisClient();
  if (redis) {
    try {
      const cached = await redis.get<string | RoomPlaybackState>(redisRoomKey(upperCode));
      if (cached) {
        const parsed: Partial<RoomPlaybackState> =
          typeof cached === 'string' ? JSON.parse(cached) : cached;
        const hydrated = hydrateRoomState(upperCode, parsed.name || `Sala ${upperCode}`, parsed);
        let token = await redis.get<string>(redisRoomTokenKey(upperCode));
        if (!token) {
          token = `tok_${crypto.randomBytes(18).toString('hex')}`;
          await redis.set(redisRoomTokenKey(upperCode), token, { ex: REDIS_ROOM_TTL_SEC });
        }

        // Mirror into local SQLite so room-scoped hostToken validation works locally
        db.prepare(`
          INSERT OR REPLACE INTO rooms (code, name, host_token, state_json, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(upperCode, hydrated.name, token, JSON.stringify(hydrated), new Date().toISOString());

        activeRooms.set(upperCode, hydrated);
        roomLastActivity.set(upperCode, Date.now());
        scheduleRoomAutoAdvance(hydrated);
        return { state: hydrated, hostToken: token };
      }
    } catch (err) {
      console.warn('[Redis] Erro ao buscar sala no Redis:', err);
    }
  }

  return null;
}

/**
 * Loads an existing room or creates a brand-new room (ONLY call from authenticated room creation / seed).
 */
export function loadOrCreateRoom(code: string, name?: string): {
  state: RoomPlaybackState;
  hostToken: string;
} {
  const upperCode = code.trim().toUpperCase();
  const existing = findExistingRoomSync(upperCode);
  if (existing) return existing;

  // Create new room
  const hostToken = `tok_${crypto.randomBytes(18).toString('hex')}`;
  const defaultPlaylist = getPlaylistById('playlist-exploracao');
  const firstTrack = defaultPlaylist?.tracks[0] || null;
  const now = Date.now();
  const presence = computeRoomPresence(upperCode, now);

  const newState: RoomPlaybackState = {
    code: upperCode,
    name: name?.trim() || `Sala ${upperCode}`,
    stateVersion: 1,
    activeSceneId: 'scene-floresta',
    activeSceneSummary: buildActiveSceneSummary('scene-floresta'),
    activePlaylistId: defaultPlaylist?.id || null,
    currentTrack: firstTrack,
    queue: defaultPlaylist?.tracks || [],
    currentIndex: 0,
    isPlaying: false,
    positionSec: 0,
    updatedAt: now,
    serverNow: now,
    volume: 0.85,
    shuffle: false,
    repeatMode: 'playlist',
    crossfadeSec: 3,
    ambientTrack: null,
    ambientIsPlaying: false,
    ambientVolume: 0.35,
    hostOnline: presence.hostOnline,
    listenerCount: presence.listenerCount,
    listeners: presence.listeners,
  };

  db.prepare(`
    INSERT OR REPLACE INTO rooms (code, name, host_token, state_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(upperCode, newState.name, hostToken, JSON.stringify(newState), new Date().toISOString());

  activeRooms.set(upperCode, newState);
  roomLastActivity.set(upperCode, now);
  return { state: newState, hostToken };
}

export function createNewRoom(name?: string): {
  state: RoomPlaybackState;
  hostToken: string;
} {
  const code = generateShortRoomCode();
  return loadOrCreateRoom(code, name);
}

export function persistRoomState(state: RoomPlaybackState): void {
  const now = Date.now();
  state.serverNow = now;
  activeRooms.set(state.code, state);
  roomLastActivity.set(state.code, now);

  db.prepare('UPDATE rooms SET state_json = ?, name = ? WHERE code = ?').run(
    JSON.stringify(state),
    state.name,
    state.code
  );

  const redis = getRedisClient();
  if (redis) {
    redis
      .set(redisRoomKey(state.code), JSON.stringify(state), { ex: REDIS_ROOM_TTL_SEC })
      .catch((err) => {
        console.warn('[Redis] Erro ao persistir sala:', err);
      });
  }
}

export async function getOrLoadRoomState(
  code: string,
  name?: string
): Promise<{ state: RoomPlaybackState; hostToken: string }> {
  const upperCode = code.trim().toUpperCase();
  const found = await findRoomState(upperCode);
  if (found) return found;

  const result = loadOrCreateRoom(upperCode, name);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(redisRoomKey(upperCode), JSON.stringify(result.state), {
        ex: REDIS_ROOM_TTL_SEC,
      });
      await redis.set(redisRoomTokenKey(upperCode), result.hostToken, {
        ex: REDIS_ROOM_TTL_SEC,
      });
    } catch {}
  }
  return result;
}

export async function executeHostCommandAsync(
  payload: HostCommandPayload,
  defaultRoomCode = 'AB12CD',
  senderSocketId?: string
): Promise<{ ok: boolean; error?: string; notFound?: boolean; state?: RoomPlaybackState }> {
  const code = (payload?.code || defaultRoomCode || 'AB12CD').trim().toUpperCase();
  const found = await findRoomState(code);
  if (!found) {
    return {
      ok: false,
      notFound: true,
      error: `Sala "${code}" não encontrada.`,
    };
  }
  activeRooms.set(code, found.state);

  const result = executeHostCommand(payload, defaultRoomCode, senderSocketId);
  return result;
}

export function executeHostCommand(
  payload: HostCommandPayload,
  defaultRoomCode = 'AB12CD',
  senderSocketId?: string
): { ok: boolean; error?: string; notFound?: boolean; state?: RoomPlaybackState } {
  const code = (payload?.code || defaultRoomCode || 'AB12CD').trim().toUpperCase();
  const found = findExistingRoomSync(code);
  if (!found) {
    return {
      ok: false,
      notFound: true,
      error: `Sala "${code}" não encontrada.`,
    };
  }

  if (!isValidHostAuth(payload?.password, payload?.hostToken, code)) {
    return {
      ok: false,
      error: 'Apenas o mestre autenticado pode controlar a reprodução desta sala.',
    };
  }

  const { state } = found;
  const now = Date.now();
  let shouldPersist = true;
  let shouldRescheduleAutoAdvance = false;

  switch (payload.action) {
    case 'play': {
      if (typeof payload.positionSec === 'number' && payload.positionSec >= 0) {
        state.positionSec = payload.positionSec;
      }
      if (!state.currentTrack && state.queue.length > 0) {
        state.currentTrack = state.queue[0];
        state.currentIndex = 0;
      }
      state.isPlaying = true;
      state.updatedAt = now;
      shouldRescheduleAutoAdvance = true;
      break;
    }

    case 'pause': {
      state.positionSec =
        typeof payload.positionSec === 'number'
          ? payload.positionSec
          : computeCurrentPosition(state, now);
      state.isPlaying = false;
      state.updatedAt = now;
      shouldRescheduleAutoAdvance = true;
      break;
    }

    case 'seek': {
      state.positionSec = Math.max(0, Number(payload.positionSec) || 0);
      state.updatedAt = now;
      shouldRescheduleAutoAdvance = true;
      break;
    }

    case 'set_track': {
      if (payload.trackId) {
        const track = getTrackById(payload.trackId);
        if (track) {
          state.currentTrack = track;
          const idx = state.queue.findIndex((t) => t.id === track.id);
          if (idx >= 0) {
            state.currentIndex = idx;
          } else {
            state.queue = [track, ...state.queue];
            state.currentIndex = 0;
          }
          state.positionSec = 0;
          state.isPlaying = true;
          state.updatedAt = now;
          shouldRescheduleAutoAdvance = true;
        }
      }
      break;
    }

    case 'set_playlist': {
      if (payload.playlistId) {
        const pl = getPlaylistById(payload.playlistId);
        if (pl) {
          const safeIndex =
            typeof payload.startIndex === 'number' && Number.isInteger(payload.startIndex)
              ? Math.max(0, Math.min(payload.startIndex, Math.max(0, pl.tracks.length - 1)))
              : 0;
          state.activePlaylistId = pl.id;
          state.queue = pl.tracks;
          state.currentIndex = safeIndex;
          state.currentTrack = pl.tracks[safeIndex] || null;
          state.positionSec = 0;
          state.isPlaying = pl.tracks.length > 0;
          state.updatedAt = now;
          shouldRescheduleAutoAdvance = true;
        }
      }
      break;
    }

    case 'trigger_scene': {
      if (payload.sceneId) {
        const scene = getSceneById(payload.sceneId);
        if (scene) {
          state.activeSceneId = scene.id;
          state.activeSceneSummary = {
            id: scene.id,
            name: scene.name,
            emoji: scene.emoji,
            color: scene.color,
          };
          if (scene.playlistId) {
            const pl = getPlaylistById(scene.playlistId);
            if (pl) {
              state.activePlaylistId = pl.id;
              state.queue = pl.tracks;
              state.currentIndex = 0;
              state.currentTrack = pl.tracks[0] || null;
              state.positionSec = 0;
              state.isPlaying = pl.tracks.length > 0;
              state.updatedAt = now;
              shouldRescheduleAutoAdvance = true;
            }
          }
          if (scene.ambientTrackId) {
            const amb = getTrackById(scene.ambientTrackId);
            if (amb) {
              state.ambientTrack = amb;
              state.ambientIsPlaying = true;
              state.ambientVolume = scene.ambientVolume;
            }
          } else {
            state.ambientIsPlaying = false;
          }
        }
      }
      break;
    }

    case 'next': {
      if (state.queue.length > 0) {
        advanceQueueInPlace(state, now, payload.positionSec !== undefined);
        shouldRescheduleAutoAdvance = true;
      }
      break;
    }

    case 'prev': {
      if (state.queue.length > 0) {
        const currentPos = computeCurrentPosition(state, now);
        if (currentPos > 4) {
          state.positionSec = 0;
          state.updatedAt = now;
        } else {
          state.currentIndex =
            (state.currentIndex - 1 + state.queue.length) % state.queue.length;
          state.currentTrack = state.queue[state.currentIndex];
          state.positionSec = 0;
          state.isPlaying = true;
          state.updatedAt = now;
        }
        shouldRescheduleAutoAdvance = true;
      }
      break;
    }

    case 'set_volume': {
      if (typeof payload.volume === 'number') {
        state.volume = Math.max(0, Math.min(1, payload.volume));
      }
      break;
    }

    case 'set_shuffle': {
      state.shuffle =
        typeof payload.shuffle === 'boolean' ? payload.shuffle : !state.shuffle;
      break;
    }

    case 'set_repeat': {
      if (payload.repeatMode && ['none', 'track', 'playlist'].includes(payload.repeatMode)) {
        state.repeatMode = payload.repeatMode;
        shouldRescheduleAutoAdvance = true;
      }
      break;
    }

    case 'set_crossfade': {
      if (typeof payload.crossfadeSec === 'number') {
        state.crossfadeSec = Math.max(0, Math.min(10, payload.crossfadeSec));
      }
      break;
    }

    case 'set_ambient': {
      if (payload.ambientTrackId !== undefined) {
        if (payload.ambientTrackId === null || payload.ambientTrackId === '') {
          state.ambientTrack = null;
          state.ambientIsPlaying = false;
        } else {
          const amb = getTrackById(payload.ambientTrackId);
          if (amb) {
            state.ambientTrack = amb;
          }
        }
      }
      if (typeof payload.ambientIsPlaying === 'boolean') {
        state.ambientIsPlaying = payload.ambientIsPlaying && Boolean(state.ambientTrack);
      }
      if (typeof payload.ambientVolume === 'number') {
        state.ambientVolume = Math.max(0, Math.min(1, payload.ambientVolume));
      }
      break;
    }

    case 'sync_heartbeat': {
      shouldPersist = false; // Never hammer SQLite/Redis every 5s on heartbeats
      if (typeof payload.positionSec === 'number' && payload.positionSec >= 0) {
        state.positionSec = payload.positionSec;
        state.updatedAt = now;
      }
      // Persist discovered YouTube duration once so computeCurrentPosition caps properly and server auto-advance works
      if (
        typeof payload.durationSec === 'number' &&
        Number.isFinite(payload.durationSec) &&
        payload.durationSec > 1 &&
        state.currentTrack
      ) {
        const roundedDur = Math.round(payload.durationSec);
        if (Math.abs((state.currentTrack.durationSec || 0) - roundedDur) >= 2) {
          const wasZero = !state.currentTrack.durationSec || state.currentTrack.durationSec <= 0;
          state.currentTrack = { ...state.currentTrack, durationSec: roundedDur };
          state.queue = state.queue.map((t) =>
            t.id === state.currentTrack!.id ? { ...t, durationSec: roundedDur } : t
          );
          try {
            db.prepare('UPDATE tracks SET duration_sec = ? WHERE id = ?').run(
              roundedDur,
              state.currentTrack.id
            );
            if (wasZero) {
              notifyDbChanged();
            }
          } catch (err) {
            console.warn('[RoomManager] Aviso ao salvar durationSec da faixa:', err);
          }
          shouldRescheduleAutoAdvance = true;
        }
      }
      break;
    }
  }

  state.stateVersion = (state.stateVersion || 0) + 1;
  state.activeSceneSummary = buildActiveSceneSummary(state.activeSceneId);

  // If the command came from a socket that initially joined as listener before authenticating, upgrade it to Host immediately
  if (senderSocketId) {
    const socketEntry = roomSockets.get(code)?.get(senderSocketId);
    if (socketEntry && !socketEntry.isHost) {
      socketEntry.isHost = true;
    }
  }

  const presence = touchRoomClient(code, payload.clientId, true);
  state.listenerCount = presence.listenerCount;
  state.hostOnline = presence.hostOnline;
  state.listeners = presence.listeners;

  if (shouldPersist) {
    persistRoomState(state);
  } else {
    state.serverNow = now;
    activeRooms.set(state.code, state);
    roomLastActivity.set(state.code, now);
  }

  if (shouldRescheduleAutoAdvance) {
    scheduleRoomAutoAdvance(state);
  }

  const broadcastState: RoomPlaybackState = {
    ...state,
    positionSec: computeCurrentPosition(state, now),
    updatedAt: now,
    serverNow: now,
  };

  if (ioInstance) {
    if (payload.action === 'sync_heartbeat' && senderSocketId) {
      ioInstance.to(code).except(senderSocketId).emit('room:state', broadcastState);
    } else {
      ioInstance.to(code).emit('room:state', broadcastState);
    }
  }

  return { ok: true, state: broadcastState };
}

export function setupSocketServer(io: Server): void {
  ioInstance = io;
  startPresenceAndEvictionSweep();

  io.on('connection', (socket: Socket) => {
    let joinedRoomCode: string | null = null;
    const cmdTimestamps: number[] = [];
    let lastPulseAt = 0;
    const VALID_PULSE_KINDS = new Set(['epico', 'tenso', 'imerso', 'aplausos']);

    const isThrottled = (): boolean => {
      const now = Date.now();
      while (cmdTimestamps.length > 0 && now - cmdTimestamps[0] > SOCKET_CMD_WINDOW_MS) {
        cmdTimestamps.shift();
      }
      if (cmdTimestamps.length >= SOCKET_CMD_MAX_IN_WINDOW) {
        return true;
      }
      cmdTimestamps.push(now);
      return false;
    };

    // NTP-style clock ping/pong for clock offset & latency compensation
    socket.on('clock:ping', (payload: { clientSentAt?: number }) => {
      socket.emit('clock:pong', {
        clientSentAt: payload?.clientSentAt || Date.now(),
        serverNow: Date.now(),
      });
    });

    // Join existing room as listener or authenticated host (returns notFound for unknown rooms)
    socket.on(
      'room:join',
      async (
        payload: {
          code?: string;
          password?: string;
          hostToken?: string;
          clientId?: string;
          displayName?: string | null;
        },
        ack?: (res: {
          ok: boolean;
          notFound?: boolean;
          state?: RoomPlaybackState;
          isHost?: boolean;
          hostToken?: string;
          error?: string;
        }) => void
      ) => {
        const code = (payload?.code || 'AB12CD').trim().toUpperCase();
        const found = await findRoomState(code);

        if (!found) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              notFound: true,
              error: `Sala "${code}" não encontrada. Verifique o código com o mestre.`,
            });
          }
          return;
        }

        if (joinedRoomCode && joinedRoomCode !== code) {
          socket.leave(joinedRoomCode);
          const prevMap = roomSockets.get(joinedRoomCode);
          if (prevMap) {
            prevMap.delete(socket.id);
            if (prevMap.size === 0) roomSockets.delete(joinedRoomCode);
            broadcastPresenceIfChanged(joinedRoomCode);
          }
        }

        joinedRoomCode = code;
        socket.join(code);

        const isHost = isValidHostAuth(payload?.password, payload?.hostToken, code);
        const cleanClientId =
          typeof payload?.clientId === 'string' && payload.clientId.trim()
            ? payload.clientId.trim()
            : undefined;

        if (!roomSockets.has(code)) {
          roomSockets.set(code, new Map());
        }
        const existingEntry = roomSockets.get(code)!.get(socket.id);
        const hasNameField = payload !== null && typeof payload === 'object' && 'displayName' in payload;
        const resolvedName = hasNameField
          ? sanitizeDisplayName(payload?.displayName)
          : existingEntry?.displayName ?? null;
        const now = Date.now();

        roomSockets.get(code)!.set(socket.id, {
          isHost,
          clientId: cleanClientId,
          displayName: resolvedName,
          joinedAt: existingEntry?.joinedAt ?? now,
        });

        // Remove any duplicate HTTP presence entry for this same clientId
        if (cleanClientId) {
          roomHttpClients.get(code)?.delete(cleanClientId);
        }

        const { state, hostToken } = found;
        const presence = broadcastPresenceIfChanged(code, true);
        state.listenerCount = presence.listenerCount;
        state.hostOnline = presence.hostOnline;
        state.listeners = presence.listeners;
        state.activeSceneSummary = buildActiveSceneSummary(state.activeSceneId);
        state.serverNow = now;

        const snapshot: RoomPlaybackState = {
          ...state,
          positionSec: computeCurrentPosition(state, now),
          updatedAt: now,
          serverNow: now,
        };

        socket.emit('room:state', snapshot);

        if (typeof ack === 'function') {
          ack({
            ok: true,
            state: snapshot,
            isHost,
            hostToken: isHost ? hostToken : undefined,
          });
        }
      }
    );

    // Optional listener display name update (no login required, persisted only in browser)
    socket.on(
      'room:set_name',
      (
        payload: { code?: string; displayName?: string | null },
        ack?: (res: { ok: boolean; displayName: string | null; listeners?: RoomListener[] }) => void
      ) => {
        const targetCode = (payload?.code || joinedRoomCode || '').trim().toUpperCase();
        if (!targetCode || targetCode !== joinedRoomCode) {
          if (typeof ack === 'function') {
            ack({ ok: false, displayName: null });
          }
          return;
        }

        const cleanName = sanitizeDisplayName(payload?.displayName);
        const entry = roomSockets.get(targetCode)?.get(socket.id);
        if (entry) {
          entry.displayName = cleanName;
        }

        const presence = broadcastPresenceIfChanged(targetCode, true);
        if (typeof ack === 'function') {
          ack({
            ok: true,
            displayName: cleanName,
            listeners: presence.listeners,
          });
        }
      }
    );

    // Lightweight listener/host atmosphere pulse (Bencho engagement, strictly whitelisted, throttled)
    socket.on(
      'room:pulse',
      (payload: { code?: string; kind?: string; senderName?: string | null }) => {
        const now = Date.now();
        if (now - lastPulseAt < 1500) return;
        const kind = typeof payload?.kind === 'string' ? payload.kind.trim().toLowerCase() : '';
        if (!VALID_PULSE_KINDS.has(kind)) return;
        const targetCode = (payload?.code || joinedRoomCode || '').trim().toUpperCase();
        if (!targetCode || targetCode !== joinedRoomCode) return;

        const entry = roomSockets.get(targetCode)?.get(socket.id);
        const senderIsHost = Boolean(entry?.isHost);
        const senderName = senderIsHost
          ? sanitizeDisplayName(payload?.senderName) ?? sanitizeDisplayName(entry?.displayName) ?? 'Mestre'
          : sanitizeDisplayName(entry?.displayName) ?? sanitizeDisplayName(payload?.senderName);

        lastPulseAt = now;
        io.to(targetCode).emit('room:pulse', {
          id: `${now}-${crypto.randomBytes(3).toString('hex')}`,
          code: targetCode,
          kind,
          senderName,
          senderIsHost,
          sentAt: now,
        });
      }
    );

    // Host command handler with per-socket burst throttle
    socket.on(
      'host:command',
      (
        payload: HostCommandPayload,
        ack?: (res: { ok: boolean; error?: string; notFound?: boolean; state?: RoomPlaybackState }) => void
      ) => {
        if (isThrottled()) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              error: 'Muitos comandos em sequência. Aguarde um instante.',
            });
          }
          return;
        }

        const result = executeHostCommand(payload, joinedRoomCode || 'AB12CD', socket.id);
        if (typeof ack === 'function') {
          ack(result);
        }
      }
    );

    socket.on('disconnect', () => {
      if (joinedRoomCode) {
        const map = roomSockets.get(joinedRoomCode);
        if (map) {
          const meta = map.get(socket.id);
          map.delete(socket.id);
          if (meta?.clientId) {
            roomHttpClients.get(joinedRoomCode)?.delete(meta.clientId);
          }
          if (map.size === 0) {
            roomSockets.delete(joinedRoomCode);
          }
          broadcastPresenceIfChanged(joinedRoomCode, true);
        }
      }
    });
  });
}

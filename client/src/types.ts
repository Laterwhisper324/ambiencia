export type TrackSourceType = 'mp3' | 'youtube';
export type RepeatMode = 'none' | 'track' | 'playlist';
export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';
export type TransportKind = 'websocket' | 'polling' | 'http';
export type PulseKind = 'epico' | 'tenso' | 'imerso' | 'aplausos';

export interface RoomPulseEvent {
  id: string;
  code: string;
  kind: PulseKind;
  senderName?: string | null;
  senderIsHost?: boolean;
  sentAt: number;
}

export interface RoomListener {
  id: string;
  name: string | null;
  joinedAt: number;
}

export interface LatencySample {
  ts: number;
  rttMs: number;
  offsetMs: number;
}

export interface ConnectionTelemetry {
  samples: LatencySample[];
  rttMs: number;
  avgRttMs: number;
  minRttMs: number;
  maxRttMs: number;
  jitterMs: number;
  clockOffsetMs: number;
  stabilityScore: number;
  transport: TransportKind;
  reconnectCount: number;
  isOnline: boolean;
  lastSyncAt: number | null;
}

export interface ActiveSceneSummary {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export interface Track {
  id: string;
  title: string;
  sourceType: TrackSourceType;
  storageKey: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  youtubeId: string | null;
  youtubeUrl: string | null;
  thumbnailUrl: string | null;
  durationSec: number;
  tags: string[];
  isAmbient: boolean;
  createdAt: string;
}

export interface MasterProfile {
  id: string;
  name: string;
  avatar: string;
  color: string;
  description: string;
  playlistCount?: number;
  sceneCount?: number;
  createdAt: string;
}

export interface Playlist {
  id: string;
  profileId: string;
  name: string;
  description: string;
  tracks: Track[];
  createdAt: string;
}

export interface SceneButton {
  id: string;
  profileId: string;
  name: string;
  emoji: string;
  color: string;
  playlistId: string | null;
  ambientTrackId: string | null;
  ambientVolume: number;
  shortcutKey: number | null;
  position: number;
  createdAt: string;
}

export interface RoomPlaybackState {
  code: string;
  name: string;
  stateVersion?: number;
  activeSceneId: string | null;
  activeSceneSummary?: ActiveSceneSummary | null;
  activePlaylistId: string | null;
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  positionSec: number;
  updatedAt: number;
  serverNow: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  crossfadeSec: number;
  ambientTrack: Track | null;
  ambientIsPlaying: boolean;
  ambientVolume: number;
  listenerCount: number;
  listeners?: RoomListener[];
  hostOnline?: boolean;
}

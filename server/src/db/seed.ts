import crypto from 'crypto';
import { db, DEFAULT_PROFILE_ID, ensureDefaultProfile, initSchema } from './database';
import { hydrateFromCloudOnStartup } from './cloudPersistence';
import { getStorageProvider } from '../storage/StorageProvider';
import { generateDemoAudioBuffer, type SynthPreset } from '../utils/demoAudioGenerator';
import type { RoomPlaybackState } from '../types';

function ensureDefaultRoom(now: string): void {
  const defaultState: RoomPlaybackState = {
    code: 'AB12CD',
    name: 'Mesa Principal — Crônicas de Ambiência',
    stateVersion: 1,
    activeSceneId: 'scene-floresta',
    activeSceneSummary: {
      id: 'scene-floresta',
      name: 'Floresta',
      emoji: 'trees',
      color: '#ffffff',
    },
    activePlaylistId: 'playlist-exploracao',
    currentTrack: null,
    queue: [],
    currentIndex: 0,
    isPlaying: false,
    positionSec: 0,
    updatedAt: Date.now(),
    serverNow: Date.now(),
    volume: 0.85,
    shuffle: false,
    repeatMode: 'playlist',
    crossfadeSec: 3,
    ambientTrack: null,
    ambientIsPlaying: false,
    ambientVolume: 0.35,
    hostOnline: false,
    listenerCount: 0,
    listeners: [],
  };

  const randomToken = `tok_${crypto.randomBytes(18).toString('hex')}`;
  db.prepare(`
    INSERT OR IGNORE INTO rooms (code, name, host_token, state_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run('AB12CD', defaultState.name, randomToken, JSON.stringify(defaultState), now);
}

export async function ensureSeedData(): Promise<void> {
  initSchema();
  ensureDefaultProfile();

  const now = new Date().toISOString();
  const storage = getStorageProvider();

  // Always ensure demo audio files exist on disk so pre-seeded tracks never 404
  const demoFiles: Array<{
    id: string;
    title: string;
    filename: string;
    preset: SynthPreset;
    durationSec: number;
    tags: string[];
    isAmbient: boolean;
  }> = [
    {
      id: 'track-forest-1',
      title: 'Sussurros da Floresta Antiga',
      filename: 'seed-floresta-antiga.mp3',
      preset: 'forest_melody',
      durationSec: 20,
      tags: ['floresta', 'exploração', 'calmo', 'rpg'],
      isAmbient: false,
    },
    {
      id: 'track-battle-1',
      title: 'Tambores da Emboscada Épica',
      filename: 'seed-batalha-tambores.mp3',
      preset: 'battle_drums',
      durationSec: 18,
      tags: ['batalha', 'combate', 'épico', 'boss'],
      isAmbient: false,
    },
    {
      id: 'track-tavern-1',
      title: 'Alaúde da Estalagem do Dragão Verde',
      filename: 'seed-taverna-alaude.mp3',
      preset: 'tavern_lute',
      durationSec: 20,
      tags: ['taverna', 'descanso', 'medieval', 'bardos'],
      isAmbient: false,
    },
    {
      id: 'track-suspense-1',
      title: 'Ecos da Masmorra Subterrânea',
      filename: 'seed-suspense-masmorra.mp3',
      preset: 'suspense_drone',
      durationSec: 20,
      tags: ['suspense', 'mistério', 'masmorra', 'terror'],
      isAmbient: false,
    },
    {
      id: 'track-amb-rain',
      title: 'Chuva Densa na Floresta (Camada Ambiente)',
      filename: 'seed-ambiente-chuva.mp3',
      preset: 'rain_loop',
      durationSec: 20,
      tags: ['ambiente', 'chuva', 'tempestade', 'loop'],
      isAmbient: true,
    },
    {
      id: 'track-amb-fire',
      title: 'Lareira Crepitante da Taverna (Camada Ambiente)',
      filename: 'seed-ambiente-lareira.mp3',
      preset: 'campfire_loop',
      durationSec: 20,
      tags: ['ambiente', 'fogueira', 'taverna', 'loop'],
      isAmbient: true,
    },
    {
      id: 'track-amb-ocean',
      title: 'Marés e Vento Costeiro (Camada Ambiente)',
      filename: 'seed-ambiente-mar.mp3',
      preset: 'ocean_loop',
      durationSec: 20,
      tags: ['ambiente', 'mar', 'oceano', 'loop'],
      isAmbient: true,
    },
  ];

  const insertTrack = db.prepare(`
    INSERT OR IGNORE INTO tracks (
      id, title, source_type, storage_key, original_filename, mime_type,
      size_bytes, youtube_id, youtube_url, thumbnail_url, duration_sec, tags, is_ambient, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of demoFiles) {
    const exists = await storage.fileExists(item.filename);
    if (!exists) {
      // Yield to the event loop between synthesized WAV buffers so Render Free 0.1 vCPU
      // stays immediately responsive to /health and / requests during cold boot.
      await new Promise<void>((resolve) => setImmediate(resolve));
      const buf = generateDemoAudioBuffer(item.preset, item.durationSec);
      await storage.saveFile(buf, item.filename, 'audio/wav', item.filename);
    }
    // Always ensure built-in demo track rows exist before hydrating cloud scenes/playlists
    const approxBytes = 44 + 22050 * item.durationSec * 2;
    insertTrack.run(
      item.id,
      item.title,
      'mp3',
      item.filename,
      item.filename,
      'audio/wav',
      approxBytes,
      null,
      null,
      null,
      item.durationSec,
      JSON.stringify(item.tags),
      item.isAmbient ? 1 : 0,
      now
    );
  }

  // Hydrate persisted profiles, link tracks, playlists & scenes from Upstash Redis (if configured)
  const hydratedFromCloud = await hydrateFromCloudOnStartup();
  ensureDefaultRoom(now);

  if (hydratedFromCloud) {
    return;
  }

  const existingCount = db
    .prepare('SELECT COUNT(*) as total FROM playlists')
    .get() as { total: number };

  if (existingCount.total > 0) {
    return;
  }

  console.log('[Seed] Populando banco de dados SQLite com faixas, playlists e cenas de exemplo...');

  // Add curated YouTube tracks (reproduzidos exclusivamente pela YouTube IFrame Player API)
  insertTrack.run(
    'track-yt-1',
    'Lofi Fantasy Ambience — Estudo & Acampamento (YouTube)',
    'youtube',
    null,
    null,
    null,
    null,
    'jfKfPfyJRdk',
    'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    0,
    JSON.stringify(['youtube', 'acampamento', 'relaxante']),
    0,
    now
  );

  insertTrack.run(
    'track-yt-2',
    'Synthwave / Cyberpunk Night Encounter (YouTube)',
    'youtube',
    null,
    null,
    null,
    null,
    '4xDzrJKXOOY',
    'https://www.youtube.com/watch?v=4xDzrJKXOOY',
    'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
    0,
    JSON.stringify(['youtube', 'ação', 'noturno']),
    0,
    now
  );

  // Create 3 example Playlists (minimum required: 2)
  const insertPlaylist = db.prepare(`
    INSERT INTO playlists (id, profile_id, name, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  insertPlaylist.run(
    'playlist-exploracao',
    DEFAULT_PROFILE_ID,
    'Exploração & Ermos',
    'Trilhas serenas e misteriosas para viagens por florestas, costas marítimas e ruínas antigas.',
    now
  );

  insertPlaylist.run(
    'playlist-combate',
    DEFAULT_PROFILE_ID,
    'Combate & Masmorras',
    'Percussão intensa e atmosferas tensas para iniciativa, chefes e exploração de masmorras.',
    now
  );

  insertPlaylist.run(
    'playlist-taverna',
    DEFAULT_PROFILE_ID,
    'Taverna & Descanso Curto',
    'Música acolhedora de alaúde e violão para interações sociais em cidades e estalagens.',
    now
  );

  const insertPlaylistTrack = db.prepare(`
    INSERT INTO playlist_tracks (playlist_id, track_id, position)
    VALUES (?, ?, ?)
  `);

  // Tracks for Playlist 1: Exploração & Ermos
  insertPlaylistTrack.run('playlist-exploracao', 'track-forest-1', 0);
  insertPlaylistTrack.run('playlist-exploracao', 'track-suspense-1', 1);
  insertPlaylistTrack.run('playlist-exploracao', 'track-yt-1', 2);

  // Tracks for Playlist 2: Combate & Masmorras
  insertPlaylistTrack.run('playlist-combate', 'track-battle-1', 0);
  insertPlaylistTrack.run('playlist-combate', 'track-suspense-1', 1);
  insertPlaylistTrack.run('playlist-combate', 'track-yt-2', 2);

  // Tracks for Playlist 3: Taverna & Descanso Curto
  insertPlaylistTrack.run('playlist-taverna', 'track-tavern-1', 0);
  insertPlaylistTrack.run('playlist-taverna', 'track-forest-1', 1);
  insertPlaylistTrack.run('playlist-taverna', 'track-yt-1', 2);

  // Create 6 Scene Buttons (minimum required: 3, covering all examples from prompt)
  const insertScene = db.prepare(`
    INSERT INTO scene_buttons (
      id, profile_id, name, emoji, color, playlist_id, ambient_track_id, ambient_volume, shortcut_key, position, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const scenes = [
    {
      id: 'scene-floresta',
      name: 'Floresta',
      emoji: 'trees',
      color: '#ffffff',
      playlistId: 'playlist-exploracao',
      ambientTrackId: 'track-amb-rain',
      ambientVolume: 0.25,
      shortcutKey: 1,
      position: 0,
    },
    {
      id: 'scene-batalha',
      name: 'Batalha',
      emoji: 'swords',
      color: '#ffffff',
      playlistId: 'playlist-combate',
      ambientTrackId: null,
      ambientVolume: 0.3,
      shortcutKey: 2,
      position: 1,
    },
    {
      id: 'scene-taverna',
      name: 'Taverna',
      emoji: 'castle',
      color: '#ffffff',
      playlistId: 'playlist-taverna',
      ambientTrackId: 'track-amb-fire',
      ambientVolume: 0.35,
      shortcutKey: 3,
      position: 2,
    },
    {
      id: 'scene-mar',
      name: 'Mar',
      emoji: 'waves',
      color: '#ffffff',
      playlistId: 'playlist-exploracao',
      ambientTrackId: 'track-amb-ocean',
      ambientVolume: 0.4,
      shortcutKey: 4,
      position: 3,
    },
    {
      id: 'scene-suspense',
      name: 'Suspense',
      emoji: 'flame',
      color: '#ffffff',
      playlistId: 'playlist-combate',
      ambientTrackId: null,
      ambientVolume: 0.3,
      shortcutKey: 5,
      position: 4,
    },
    {
      id: 'scene-chuva',
      name: 'Chuva',
      emoji: 'rain',
      color: '#ffffff',
      playlistId: 'playlist-exploracao',
      ambientTrackId: 'track-amb-rain',
      ambientVolume: 0.55,
      shortcutKey: 6,
      position: 5,
    },
  ];

  for (const sc of scenes) {
    insertScene.run(
      sc.id,
      DEFAULT_PROFILE_ID,
      sc.name,
      sc.emoji,
      sc.color,
      sc.playlistId,
      sc.ambientTrackId,
      sc.ambientVolume,
      sc.shortcutKey,
      sc.position,
      now
    );
  }

  console.log('[Seed] Dados iniciais criados com sucesso (Sala padrão: AB12CD).');
}

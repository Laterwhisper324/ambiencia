import React from 'react';
import {
  AudioLines,
  BookOpen,
  Castle,
  CloudRain,
  Compass,
  Crown,
  Eye,
  Feather,
  Flame,
  Moon,
  Mountain,
  Music,
  Radio,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trees,
  User,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react';

// Regex sem literais de emoji: cobre Extended_Pictographic, FE0F, ZWJ e simbolos-icone de texto
const EMOJI_AND_SYMBOL_RE =
  /\p{Extended_Pictographic}|[\uFE0F\u200D\u2713\u2715\u2714\u2716\u2605\u2606\u25B6\u23F8\u23ED\u266A\u266B\u25CF\u25C0\u2192\u26A0\u2764]/gu;

export function containsEmoji(value: string): boolean {
  if (!value) return false;
  EMOJI_AND_SYMBOL_RE.lastIndex = 0;
  return EMOJI_AND_SYMBOL_RE.test(value);
}

/**
 * Remove emojis e simbolos-icone de texto para exibicao segura (protege dados legados no Redis/SQLite).
 */
export function stripEmoji(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(EMOJI_AND_SYMBOL_RE, '').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Remove emojis durante a digitacao sem destruir espacos finais enquanto o usuario digita.
 */
export function stripEmojiInput(value: string): string {
  if (!value) return '';
  return value.replace(EMOJI_AND_SYMBOL_RE, '');
}

export interface IconPreset {
  key: string;
  label: string;
  Icon: LucideIcon;
}

export const SCENE_ICON_PRESETS: IconPreset[] = [
  { key: 'trees', label: 'Floresta', Icon: Trees },
  { key: 'swords', label: 'Batalha', Icon: Swords },
  { key: 'castle', label: 'Taverna', Icon: Castle },
  { key: 'waves', label: 'Mar', Icon: Waves },
  { key: 'flame', label: 'Fogo', Icon: Flame },
  { key: 'rain', label: 'Chuva', Icon: CloudRain },
  { key: 'moon', label: 'Noite', Icon: Moon },
  { key: 'skull', label: 'Masmorra', Icon: Skull },
  { key: 'crown', label: 'Realeza', Icon: Crown },
  { key: 'zap', label: 'Tempestade', Icon: Zap },
  { key: 'peak', label: 'Montanha', Icon: Mountain },
  { key: 'compass', label: 'Viagem', Icon: Compass },
  { key: 'eye', label: 'Suspense', Icon: Eye },
  { key: 'music', label: 'Bardo', Icon: Music },
  { key: 'wind', label: 'Vento', Icon: Wind },
  { key: 'spark', label: 'Magia', Icon: Sparkles },
];

export const PROFILE_ICON_PRESETS: IconPreset[] = [
  { key: 'crown', label: 'Coroa', Icon: Crown },
  { key: 'shield', label: 'Escudo', Icon: Shield },
  { key: 'compass', label: 'Bússola', Icon: Compass },
  { key: 'book', label: 'Tomo', Icon: BookOpen },
  { key: 'swords', label: 'Espadas', Icon: Swords },
  { key: 'flame', label: 'Chama', Icon: Flame },
  { key: 'moon', label: 'Lua', Icon: Moon },
  { key: 'eye', label: 'Olho', Icon: Eye },
  { key: 'feather', label: 'Pena', Icon: Feather },
  { key: 'spark', label: 'Arcano', Icon: Sparkles },
  { key: 'radio', label: 'Transmissão', Icon: Radio },
  { key: 'user', label: 'Mestre', Icon: User },
];

const ICON_BY_KEY: Record<string, LucideIcon> = {
  trees: Trees,
  swords: Swords,
  castle: Castle,
  waves: Waves,
  flame: Flame,
  rain: CloudRain,
  moon: Moon,
  skull: Skull,
  crown: Crown,
  zap: Zap,
  peak: Mountain,
  compass: Compass,
  eye: Eye,
  music: Music,
  wind: Wind,
  spark: Sparkles,
  shield: Shield,
  book: BookOpen,
  feather: Feather,
  radio: Radio,
  user: User,
  audio: AudioLines,
};

// Mapeia codepoints Unicode de emojis legados (salvos anteriormente no SQLite/Redis) para chaves SVG
const LEGACY_CODEPOINT_TO_KEY: Record<number, string> = {
  0x1f332: 'trees',   // evergreen tree
  0x2694: 'swords',   // crossed swords
  0x1f3f0: 'castle',  // castle
  0x1f30a: 'waves',   // water wave
  0x1f56f: 'flame',   // candle
  0x1f525: 'flame',   // fire
  0x1f327: 'rain',    // cloud with rain
  0x1f409: 'flame',   // dragon
  0x1f480: 'skull',   // skull
  0x1f451: 'crown',   // crown
  0x1f37a: 'castle',  // beer mug / tavern
  0x1f319: 'moon',    // crescent moon
  0x26a1: 'zap',      // high voltage
  0x1f3d4: 'peak',    // snow-capped mountain
  0x1f573: 'eye',     // hole / cave
  0x1f52e: 'spark',   // crystal ball
  0x1f3ad: 'spark',   // performing arts
  0x1f9d9: 'book',    // mage
  0x1f3b2: 'compass', // game die
  0x1f987: 'moon',    // bat
  0x1f98a: 'feather', // fox
  0x1f6e1: 'shield',  // shield
  0x1f989: 'eye',     // owl
  0x1f9ed: 'compass', // compass
};

function resolveIconKey(raw: string | null | undefined, fallbackKey: string): string {
  if (!raw) return fallbackKey;
  const trimmed = raw.trim().toLowerCase();
  if (ICON_BY_KEY[trimmed]) return trimmed;

  const firstCodePoint = raw.trim().codePointAt(0);
  if (firstCodePoint && LEGACY_CODEPOINT_TO_KEY[firstCodePoint]) {
    return LEGACY_CODEPOINT_TO_KEY[firstCodePoint];
  }

  return fallbackKey;
}

export function normalizeSceneIconKey(raw?: string | null): string {
  return resolveIconKey(raw, 'spark');
}

export function normalizeProfileIconKey(raw?: string | null): string {
  return resolveIconKey(raw, 'user');
}

interface ResolvedIconProps {
  value?: string | null;
  className?: string;
  strokeWidth?: number;
}

export const SceneIcon: React.FC<ResolvedIconProps> = ({
  value,
  className = 'w-5 h-5',
  strokeWidth = 1.5,
}) => {
  const key = normalizeSceneIconKey(value);
  const IconComp = ICON_BY_KEY[key] || AudioLines;
  return <IconComp className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
};

export const ProfileIcon: React.FC<ResolvedIconProps> = ({
  value,
  className = 'w-4 h-4',
  strokeWidth = 1.5,
}) => {
  const key = normalizeProfileIconKey(value);
  const IconComp = ICON_BY_KEY[key] || User;
  return <IconComp className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
};

import React, { useState, useEffect, useId } from 'react';
import { X, Sparkles, Volume2 } from 'lucide-react';
import type { Playlist, SceneButton, Track } from '../types';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';

interface Props {
  open: boolean;
  initialScene: SceneButton | null;
  playlists: Playlist[];
  ambientTracks: Track[];
  onClose: () => void;
  onSave: (payload: {
    name: string;
    emoji: string;
    color: string;
    playlistId: string | null;
    ambientTrackId: string | null;
    ambientVolume: number;
    shortcutKey: number | null;
  }) => Promise<void>;
}

const EMOJI_PRESETS = [
  '⚔️', '🕯️', '🔥', '🌲', '🏰', '🌊', '🌧️', '🐉',
  '💀', '👑', '🍺', '🌙', '⚡', '🏔️', '🕳️', '🔮',
];

const COLOR_PRESETS = [
  { label: 'Carmesim', value: '#cc001e' },
  { label: 'Obsidiana', value: '#27272a' },
  { label: 'Gelo', value: '#cbd5e1' },
  { label: 'Ouro', value: '#f59e0b' },
  { label: 'Esmeralda', value: '#10b981' },
  { label: 'Cobalto', value: '#2563eb' },
  { label: 'Ametista', value: '#8b5cf6' },
  { label: 'Tempestade', value: '#64748b' },
];

export const SceneModal: React.FC<Props> = ({
  open,
  initialScene,
  playlists,
  ambientTracks,
  onClose,
  onSave,
}) => {
  const titleId = useId();
  const dialogRef = useDialogAccessibility(open, onClose);

  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('⚔️');
  const [color, setColor] = useState('#cc001e');
  const [playlistId, setPlaylistId] = useState<string>('');
  const [ambientTrackId, setAmbientTrackId] = useState<string>('');
  const [ambientVolume, setAmbientVolume] = useState<number>(0.35);
  const [shortcutKey, setShortcutKey] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialScene) {
      setName(initialScene.name);
      setEmoji(initialScene.emoji);
      setColor(initialScene.color || '#cc001e');
      setPlaylistId(initialScene.playlistId || '');
      setAmbientTrackId(initialScene.ambientTrackId || '');
      setAmbientVolume(initialScene.ambientVolume ?? 0.35);
      setShortcutKey(initialScene.shortcutKey ? String(initialScene.shortcutKey) : '');
    } else {
      setName('');
      setEmoji('⚔️');
      setColor('#cc001e');
      setPlaylistId(playlists[0]?.id || '');
      setAmbientTrackId('');
      setAmbientVolume(0.35);
      setShortcutKey('');
    }
    setError(null);
  }, [initialScene, open, playlists]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe um nome para a cena.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const parsedShortcut = shortcutKey ? parseInt(shortcutKey, 10) : null;
      await onSave({
        name: name.trim(),
        emoji: emoji.trim() || '🎭',
        color,
        playlistId: playlistId || null,
        ambientTrackId: ambientTrackId || null,
        ambientVolume,
        shortcutKey:
          parsedShortcut && parsedShortcut >= 1 && parsedShortcut <= 9
            ? parsedShortcut
            : null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar cena.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-lg rounded-xl border border-border-default bg-bg-surface shadow-card-elevated overflow-hidden"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4 bg-bg-inset">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent-text">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-display text-base font-bold text-ink-primary tracking-tight"
              >
                {initialScene ? 'Editar Cena de Situação' : 'Nova Cena'}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Associe uma playlist e camada ambiente para disparo instantâneo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de cena"
            className="taste-btn rounded-md p-2 text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-xs text-ink-primary"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="scene-name-input"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Nome da situação ou cena
              </label>
              <input
                id="scene-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Batalha Sangrenta"
                className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:border-accent"
                required
              />
            </div>

            <div>
              <label
                htmlFor="scene-shortcut-select"
                className="block text-xs font-medium text-ink-secondary mb-1.5"
              >
                Atalho (1 a 9)
              </label>
              <select
                id="scene-shortcut-select"
                value={shortcutKey}
                onChange={(e) => setShortcutKey(e.target.value)}
                className="w-full rounded-lg border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary focus:border-accent"
              >
                <option value="">Sem atalho</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
                  <option key={k} value={k}>
                    Tecla {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="scene-emoji-input"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Ícone da cena
            </label>
            <div className="flex items-center gap-2 mb-2">
              <input
                id="scene-emoji-input"
                type="text"
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                maxLength={4}
                className="w-16 text-center text-xl rounded-lg border border-border-default bg-bg-base px-2 py-2 text-ink-primary focus:border-accent"
              />
              <div className="flex flex-wrap gap-1.5">
                {EMOJI_PRESETS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEmoji(em)}
                    aria-pressed={emoji === em}
                    aria-label={`Escolher ícone ${em}`}
                    className={`taste-btn w-9 h-9 rounded-md flex items-center justify-center text-base border ${
                      emoji === em
                        ? 'bg-accent/20 border-accent text-white'
                        : 'bg-bg-elevated border-border-default hover:border-border-strong text-ink-primary'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-secondary mb-1.5">
              Cor de destaque
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setColor(preset.value)}
                  aria-pressed={color.toLowerCase() === preset.value.toLowerCase()}
                  className={`taste-btn flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium border ${
                    color.toLowerCase() === preset.value.toLowerCase()
                      ? 'border-accent bg-bg-hover text-ink-primary shadow-brand-glow-sm'
                      : 'border-border-default bg-bg-base text-ink-secondary hover:border-border-strong'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full inline-block border border-white/20"
                    style={{ backgroundColor: preset.value }}
                    aria-hidden="true"
                  />
                  {preset.label}
                </button>
              ))}
              <input
                type="color"
                aria-label="Escolher cor personalizada"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-8 w-11 cursor-pointer rounded-md border border-border-default bg-bg-base p-1"
                title="Escolher cor personalizada"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="scene-playlist-select"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Playlist principal associada
            </label>
            <select
              id="scene-playlist-select"
              value={playlistId}
              onChange={(e) => setPlaylistId(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-sm text-ink-primary focus:border-accent"
            >
              <option value="">-- Nenhuma playlist (apenas som ambiente) --</option>
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({pl.tracks.length} faixas)
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-border-default bg-bg-base p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="scene-ambient-select"
                className="text-xs font-semibold text-accent-text flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                Camada de som ambiente em loop
              </label>
              <span className="text-xs font-mono tabular-nums text-ink-primary">
                {Math.round(ambientVolume * 100)}%
              </span>
            </div>

            <select
              id="scene-ambient-select"
              value={ambientTrackId}
              onChange={(e) => setAmbientTrackId(e.target.value)}
              className="w-full rounded-md border border-border-default bg-bg-surface px-3.5 py-2 text-xs text-ink-primary focus:border-accent"
            >
              <option value="">Sem som ambiente nesta cena</option>
              {ambientTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.isAmbient ? '[Ambiente] ' : '[Áudio] '}
                  {t.title}
                </option>
              ))}
            </select>

            {ambientTrackId && (
              <div className="flex items-center gap-3 pt-1">
                <label htmlFor="scene-ambient-vol" className="text-xs text-ink-secondary">
                  Volume:
                </label>
                <input
                  id="scene-ambient-vol"
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={ambientVolume}
                  onChange={(e) => setAmbientVolume(parseFloat(e.target.value))}
                  className="flex-1 cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
            <button
              type="button"
              onClick={onClose}
              className="taste-btn rounded-lg border border-border-default bg-bg-elevated px-5 py-2.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="taste-btn rounded-lg bg-accent hover:bg-accent-hover px-6 py-2.5 text-xs font-bold text-white shadow-brand-glow-sm disabled:opacity-50"
            >
              {saving ? 'Salvando...' : initialScene ? 'Salvar alterações' : 'Criar cena'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

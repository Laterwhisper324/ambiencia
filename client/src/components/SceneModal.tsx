import React, { useState, useEffect, useRef } from 'react';
import { X, Volume2, Keyboard, AlertCircle } from 'lucide-react';
import type { Playlist, SceneButton, Track } from '../types';
import {
  SCENE_ICON_PRESETS,
  containsEmoji,
  normalizeSceneIconKey,
  stripEmoji,
  stripEmojiInput,
} from '../utils/icons';

interface SceneModalProps {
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

export const SceneModal: React.FC<SceneModalProps> = ({
  open,
  initialScene,
  playlists,
  ambientTracks,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [iconKey, setIconKey] = useState('swords');
  const [playlistId, setPlaylistId] = useState<string>('');
  const [ambientTrackId, setAmbientTrackId] = useState<string>('');
  const [ambientVolume, setAmbientVolume] = useState<number>(0.35);
  const [shortcutKey, setShortcutKey] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emojiStrippedHint, setEmojiStrippedHint] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setEmojiStrippedHint(false);
      if (initialScene) {
        setName(stripEmoji(initialScene.name));
        setIconKey(normalizeSceneIconKey(initialScene.emoji));
        setPlaylistId(initialScene.playlistId || '');
        setAmbientTrackId(initialScene.ambientTrackId || '');
        setAmbientVolume(initialScene.ambientVolume ?? 0.35);
        setShortcutKey(initialScene.shortcutKey ? String(initialScene.shortcutKey) : '');
      } else {
        setName('');
        setIconKey('swords');
        setPlaylistId(playlists[0]?.id || '');
        setAmbientTrackId('');
        setAmbientVolume(0.35);
        setShortcutKey('');
      }
      setError(null);
    }
  }, [open, initialScene, playlists]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleNameChange = (raw: string) => {
    if (containsEmoji(raw)) {
      setEmojiStrippedHint(true);
      setName(stripEmojiInput(raw));
    } else {
      setName(raw);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = stripEmoji(name);
    if (!cleanedName) {
      setError('Informe um nome para a cena.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: cleanedName,
        emoji: iconKey || 'spark',
        color: '#ffffff',
        playlistId: playlistId || null,
        ambientTrackId: ambientTrackId || null,
        ambientVolume,
        shortcutKey: shortcutKey ? parseInt(shortcutKey, 10) : null,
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
      className="fixed inset-0 z-50 flex items-center justify-center modal-scrim p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="scene-modal-title"
        className="w-full max-w-lg rounded-sharp border border-border-strong bg-bg-surface text-ink-primary overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border-default px-6 py-4">
          <h2
            id="scene-modal-title"
            className="font-display text-xl uppercase tracking-wide text-ink-primary"
          >
            {initialScene ? 'Editar botão de cena' : 'Novo botão de cena'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de cena"
            className="ui-transition rounded-sharp p-1.5 text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="rounded-sharp border border-dashed border-border-strong bg-bg-base px-4 py-2.5 text-xs text-ink-primary flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Nome + Atalho */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="scene-name-input"
                className="block text-xs font-medium text-ink-muted mb-2"
              >
                Nome da cena
              </label>
              <input
                id="scene-name-input"
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ex.: Floresta, Batalha, Taverna"
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                maxLength={60}
                autoFocus
              />
              {emojiStrippedHint && (
                <p className="mt-1.5 text-xs text-ink-dim">
                  Emojis não são suportados no texto e foram removidos. Selecione um ícone abaixo.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="scene-shortcut-select"
                className="flex items-center gap-1.5 text-xs font-medium text-ink-muted mb-2"
              >
                <Keyboard className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                Atalho
              </label>
              <select
                id="scene-shortcut-select"
                value={shortcutKey}
                onChange={(e) => setShortcutKey(e.target.value)}
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3 py-2.5 text-sm text-ink-primary focus:border-border-strong"
              >
                <option value="">Sem atalho</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
                  <option key={k} value={String(k)}>
                    Tecla {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Seletor de icone SVG monocromatico */}
          <div>
            <span className="block text-xs font-medium text-ink-muted mb-2">
              Ícone da cena
            </span>
            <div className="grid grid-cols-8 gap-1.5">
              {SCENE_ICON_PRESETS.map(({ key, label, Icon }) => {
                const selected = iconKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIconKey(key)}
                    aria-label={`Ícone ${label}`}
                    aria-pressed={selected}
                    title={label}
                    className={`ui-transition h-10 rounded-sharp flex items-center justify-center border ${
                      selected
                        ? 'bg-accent text-accent-ink border-accent'
                        : 'bg-bg-base text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playlist Principal */}
          <div className="divider-dotted pt-4">
            <label
              htmlFor="scene-playlist-select"
              className="block text-xs font-medium text-ink-muted mb-2"
            >
              Playlist principal da cena
            </label>
            <select
              id="scene-playlist-select"
              value={playlistId}
              onChange={(e) => setPlaylistId(e.target.value)}
              className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary focus:border-border-strong"
            >
              <option value="">(Nenhuma playlist vinculada)</option>
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {stripEmoji(pl.name)} ({pl.tracks.length} faixas)
                </option>
              ))}
            </select>
          </div>

          {/* Camada Ambiente */}
          <div className="divider-dotted pt-4 space-y-3">
            <label
              htmlFor="scene-ambient-select"
              className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
            >
              <Volume2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              Camada ambiente em loop (opcional)
            </label>
            <select
              id="scene-ambient-select"
              value={ambientTrackId}
              onChange={(e) => setAmbientTrackId(e.target.value)}
              className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary focus:border-border-strong"
            >
              <option value="">Sem som ambiente adicional</option>
              {ambientTracks.some((t) => t.isAmbient) && (
                <optgroup label="Sons ambiente">
                  {ambientTracks
                    .filter((t) => t.isAmbient)
                    .map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {stripEmoji(tr.title)} ({tr.sourceType === 'youtube' ? 'YouTube' : 'MP3'})
                      </option>
                    ))}
                </optgroup>
              )}
              {ambientTracks.some((t) => !t.isAmbient && t.sourceType === 'youtube') && (
                <optgroup label="Biblioteca · YouTube">
                  {ambientTracks
                    .filter((t) => !t.isAmbient && t.sourceType === 'youtube')
                    .map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {stripEmoji(tr.title)}
                      </option>
                    ))}
                </optgroup>
              )}
              {ambientTracks.some((t) => !t.isAmbient && t.sourceType === 'mp3') && (
                <optgroup label="Biblioteca · Áudio local">
                  {ambientTracks
                    .filter((t) => !t.isAmbient && t.sourceType === 'mp3')
                    .map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {stripEmoji(tr.title)}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>

            {ambientTrackId && (
              <div className="pt-1">
                <div className="flex justify-between text-xs text-ink-muted mb-1.5">
                  <label htmlFor="scene-ambient-volume">Volume da camada ambiente</label>
                  <span className="tabular-nums text-ink-primary">
                    {Math.round(ambientVolume * 100)}%
                  </span>
                </div>
                <input
                  id="scene-ambient-volume"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ambientVolume}
                  onChange={(e) => setAmbientVolume(parseFloat(e.target.value))}
                  className="w-full cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="divider-dotted pt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="btn-outline px-4 py-2 text-xs uppercase"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary px-5 py-2 text-xs uppercase"
            >
              {saving ? 'Salvando...' : initialScene ? 'Salvar cena' : 'Criar cena'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

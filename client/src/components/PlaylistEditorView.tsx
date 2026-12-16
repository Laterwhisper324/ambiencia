import React, { useState } from 'react';
import {
  Play,
  GripVertical,
  Trash2,
  Plus,
  Copy,
  Edit3,
  Check,
  X,
  Music,
  Youtube,
  ArrowUp,
  ArrowDown,
  AlertCircle,
} from 'lucide-react';
import type { Playlist, Track } from '../types';
import { api } from '../services/api';
import { useFeedback } from './FeedbackContext';
import { containsEmoji, stripEmoji, stripEmojiInput } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';

interface Props {
  playlist: Playlist;
  allTracks: Track[];
  activeProfileId: string;
  currentTrackId: string | null;
  onPlayPlaylist: (playlist: Playlist, startIndex?: number) => void;
  onRefreshData: () => Promise<void>;
  onSelectPlaylistId: (id: string | null) => void;
}

export const PlaylistEditorView: React.FC<Props> = ({
  playlist,
  allTracks,
  activeProfileId,
  currentTrackId,
  onPlayPlaylist,
  onRefreshData,
  onSelectPlaylistId,
}) => {
  const { confirm, toast } = useFeedback();
  const [editingHeader, setEditingHeader] = useState(false);
  const [name, setName] = useState(stripEmoji(playlist.name));
  const [description, setDescription] = useState(stripEmoji(playlist.description));
  const [emojiStrippedHint, setEmojiStrippedHint] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [selectedAddTrackId, setSelectedAddTrackId] = useState<string>('');
  const [ytImportUrl, setYtImportUrl] = useState<string>('');
  const [importingYt, setImportingYt] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);

  const safePlaylistName = stripEmoji(playlist.name) || 'Playlist';
  const safePlaylistDesc = stripEmoji(playlist.description);

  const handleSafeInput = (raw: string, setter: (v: string) => void) => {
    if (containsEmoji(raw)) {
      setEmojiStrippedHint(true);
      setter(stripEmojiInput(raw));
    } else {
      setter(raw);
    }
  };

  const handleSaveHeader = async () => {
    const cleanedName = stripEmoji(name);
    if (!cleanedName) return;
    await api.updatePlaylist(playlist.id, {
      name: cleanedName,
      description: stripEmoji(description),
    });
    setEditingHeader(false);
    setEmojiStrippedHint(false);
    await onRefreshData();
  };

  const handleDuplicate = async () => {
    const { playlist: copy } = await api.duplicatePlaylist(
      playlist.id,
      undefined,
      activeProfileId
    );
    await onRefreshData();
    onSelectPlaylistId(copy.id);
  };

  const handleDeletePlaylist = async () => {
    const ok = await confirm({
      title: 'Excluir playlist',
      message: `Deseja excluir a playlist "${safePlaylistName}"? As faixas continuam salvas na Biblioteca.`,
      confirmLabel: 'Excluir playlist',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePlaylist(playlist.id);
      await onRefreshData();
      onSelectPlaylistId(null);
      toast(`Playlist "${safePlaylistName}" excluída.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao excluir playlist.', 'error');
    }
  };

  const handleReorder = async (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= playlist.tracks.length) return;
    const updated = [...playlist.tracks];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    await api.reorderPlaylistTracks(
      playlist.id,
      updated.map((t) => t.id)
    );
    await onRefreshData();
  };

  const handleRemoveAtIndex = async (idx: number) => {
    const updated = playlist.tracks.filter((_, i) => i !== idx);
    await api.reorderPlaylistTracks(
      playlist.id,
      updated.map((t) => t.id)
    );
    await onRefreshData();
  };

  const handleAddTrack = async () => {
    if (!selectedAddTrackId) return;
    await api.addTrackToPlaylist(playlist.id, selectedAddTrackId);
    setSelectedAddTrackId('');
    await onRefreshData();
  };

  const handleImportYouTubeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytImportUrl.trim()) return;
    setImportingYt(true);
    setImportError(null);
    try {
      const res = await api.addYouTubeTrack({
        url: ytImportUrl.trim(),
        targetPlaylistId: playlist.id,
        profileId: activeProfileId,
      });
      if (!res.isPlaylistImport && res.track) {
        await api.addTrackToPlaylist(playlist.id, res.track.id);
      }
      setYtImportUrl('');
      await onRefreshData();
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Erro ao importar playlist ou link do YouTube.'
      );
    } finally {
      setImportingYt(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Cabecalho da playlist */}
      <div className="rounded-sharp border border-border-default bg-bg-surface p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {editingHeader ? (
            <div className="flex-1 space-y-2.5 min-w-[280px]">
              <input
                type="text"
                aria-label="Nome da playlist"
                value={name}
                onChange={(e) => handleSafeInput(e.target.value, setName)}
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2 text-base font-semibold text-ink-primary focus:border-border-strong"
              />
              <input
                type="text"
                aria-label="Descrição da playlist"
                value={description}
                onChange={(e) => handleSafeInput(e.target.value, setDescription)}
                placeholder="Descrição da playlist..."
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2 text-xs text-ink-muted placeholder-ink-dim focus:border-border-strong"
              />
              {emojiStrippedHint && (
                <p className="text-xs text-ink-dim">
                  Emojis não são suportados e foram removidos.
                </p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveHeader}
                  className="btn-primary px-4 py-1.5 text-xs uppercase"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingHeader(false);
                    setEmojiStrippedHint(false);
                  }}
                  className="btn-outline px-3.5 py-1.5 text-xs uppercase"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="font-display text-3xl uppercase tracking-wide text-ink-primary truncate leading-tight">
                  {safePlaylistName}
                </h1>
                <span className="text-xs tabular-nums text-ink-muted border border-border-default px-2 py-0.5 rounded-sharp">
                  {playlist.tracks.length} {playlist.tracks.length === 1 ? 'faixa' : 'faixas'}
                </span>
              </div>
              <p className="text-sm text-ink-muted">
                {safePlaylistDesc || 'Arraste ou use as setas para reordenar a sequência de reprodução.'}
              </p>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPlayPlaylist(playlist, 0)}
              disabled={playlist.tracks.length === 0}
              className="btn-primary px-4 py-2 text-xs uppercase"
            >
              <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Tocar playlist</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setName(safePlaylistName);
                setDescription(safePlaylistDesc);
                setEmojiStrippedHint(false);
                setEditingHeader(true);
              }}
              className="btn-outline px-3.5 py-2 text-xs uppercase"
              title="Renomear playlist"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Renomear</span>
            </button>

            <button
              type="button"
              onClick={handleDuplicate}
              className="btn-outline px-3.5 py-2 text-xs uppercase"
              title="Duplicar playlist"
            >
              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Duplicar</span>
            </button>

            <button
              type="button"
              onClick={handleDeletePlaylist}
              aria-label={`Excluir playlist ${safePlaylistName}`}
              className="btn-outline px-2.5 py-2 text-xs"
              title="Excluir playlist"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inclusao de faixas */}
        <div className="divider-dotted pt-5 space-y-3">
          {importError && (
            <div
              role="alert"
              className="rounded-sharp border border-dashed border-border-strong bg-bg-base px-4 py-2.5 text-xs text-ink-primary flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{importError}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Selecionar faixa da biblioteca para adicionar"
              value={selectedAddTrackId}
              onChange={(e) => setSelectedAddTrackId(e.target.value)}
              className="flex-1 rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-xs text-ink-primary focus:border-border-strong"
            >
              <option value="">Selecionar faixa da biblioteca para incluir…</option>
              {allTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.sourceType.toUpperCase()}] {stripEmoji(t.title)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddTrack}
              disabled={!selectedAddTrackId}
              className="btn-outline px-4 py-2.5 text-xs uppercase shrink-0"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Adicionar</span>
            </button>
          </div>

          <form onSubmit={handleImportYouTubeUrl} className="flex items-center gap-2.5">
            <input
              type="text"
              aria-label="Link de vídeo ou playlist do YouTube"
              value={ytImportUrl}
              onChange={(e) => setYtImportUrl(e.target.value)}
              placeholder="Cole link de vídeo ou playlist do YouTube (music.youtube.com/playlist?list=...)"
              className="flex-1 rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
            />
            <button
              type="submit"
              disabled={!ytImportUrl.trim() || importingYt}
              className="btn-primary px-4 py-2.5 text-xs uppercase shrink-0"
            >
              <Youtube className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{importingYt ? 'Importando...' : 'Importar do YouTube'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Lista reordenavel de faixas */}
      {playlist.tracks.length === 0 ? (
        <div className="rounded-sharp border border-dashed border-border-default bg-bg-surface p-12 text-center space-y-2">
          <Music className="w-7 h-7 text-ink-dim mx-auto" strokeWidth={1.5} aria-hidden="true" />
          <p className="font-display text-lg uppercase tracking-wide text-ink-primary">
            Playlist vazia
          </p>
          <p className="text-xs text-ink-muted">
            Adicione faixas da biblioteca ou cole links do YouTube acima para montar a sequência.
          </p>
        </div>
      ) : (
        <div className="rounded-sharp border border-border-default bg-bg-surface divide-y divide-border-default">
          {playlist.tracks.map((track, idx) => {
            const isPlayingThis = currentTrackId === track.id;
            const isDragOver = dragOverIndex === idx;
            const safeTitle = stripEmoji(track.title) || 'Faixa sem título';

            return (
              <div
                key={`${track.id}-${idx}`}
                draggable
                onDragStart={() => setDraggedIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDragLeave={() => setDragOverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverIndex(null);
                  if (draggedIndex !== null) {
                    handleReorder(draggedIndex, idx);
                    setDraggedIndex(null);
                  }
                }}
                className={`ui-transition px-4 py-3 flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing ${
                  isDragOver
                    ? 'bg-bg-surface-2 outline outline-1 outline-border-strong'
                    : isPlayingThis
                    ? 'bg-bg-surface-2'
                    : 'hover:bg-bg-surface-2'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <GripVertical
                    className="w-4 h-4 text-ink-dim shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="w-6 text-xs tabular-nums text-ink-dim text-center shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPlayPlaylist(playlist, idx)}
                    aria-label={`Tocar a partir da faixa ${safeTitle}`}
                    className={`ui-transition w-8 h-8 rounded-sharp border flex items-center justify-center shrink-0 ${
                      isPlayingThis
                        ? 'bg-accent text-accent-ink border-accent'
                        : 'bg-bg-base text-ink-primary border-border-default hover:border-border-strong'
                    }`}
                    title="Tocar a partir desta faixa"
                  >
                    {isPlayingThis ? (
                      <EqualizerBars active={true} />
                    ) : (
                      <Play className="w-3.5 h-3.5 ml-0.5" strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-ink-primary truncate">
                        {safeTitle}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-sharp border border-border-default text-ink-dim shrink-0">
                        {track.sourceType === 'youtube' ? 'YouTube' : 'MP3'}
                      </span>
                    </div>
                    {track.tags.length > 0 && (
                      <div className="text-xs text-ink-dim truncate mt-0.5">
                        {track.tags.map((t) => `#${stripEmoji(t)}`).join('  ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReorder(idx, idx - 1)}
                    disabled={idx === 0}
                    aria-label={`Mover ${safeTitle} para cima`}
                    className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-base disabled:opacity-25"
                    title="Mover para cima"
                  >
                    <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReorder(idx, idx + 1)}
                    disabled={idx === playlist.tracks.length - 1}
                    aria-label={`Mover ${safeTitle} para baixo`}
                    className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-base disabled:opacity-25"
                    title="Mover para baixo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAtIndex(idx)}
                    aria-label={`Remover ${safeTitle} da playlist`}
                    className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-base"
                    title="Remover faixa da playlist"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

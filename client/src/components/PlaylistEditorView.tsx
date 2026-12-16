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
} from 'lucide-react';
import type { Playlist, Track } from '../types';
import { api } from '../services/api';
import { useFeedback } from './FeedbackContext';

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
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [selectedAddTrackId, setSelectedAddTrackId] = useState<string>('');
  const [ytImportUrl, setYtImportUrl] = useState<string>('');
  const [importingYt, setImportingYt] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);

  const handleSaveHeader = async () => {
    if (!name.trim()) return;
    await api.updatePlaylist(playlist.id, {
      name: name.trim(),
      description: description.trim(),
    });
    setEditingHeader(false);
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
      message: `Deseja excluir a playlist "${playlist.name}"? As faixas continuam salvas na Biblioteca.`,
      confirmLabel: 'Excluir playlist',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePlaylist(playlist.id);
      await onRefreshData();
      onSelectPlaylistId(null);
      toast(`Playlist "${playlist.name}" excluída.`, 'success');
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
    <div className="space-y-5">
      {/* Playlist Header Card */}
      <div className="taste-card rounded-xl border border-border-default bg-bg-surface p-6 shadow-card-elevated">
        <div className="flex items-center justify-between gap-4">
          {editingHeader ? (
            <div className="flex-1 space-y-2">
              <input
                type="text"
                aria-label="Nome da playlist"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2 text-base font-bold text-ink-primary focus:border-accent"
              />
              <input
                type="text"
                aria-label="Descrição da playlist"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição da playlist..."
                className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2 text-xs text-ink-secondary placeholder-ink-muted focus:border-accent"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveHeader}
                  className="taste-btn inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-1.5 text-xs font-bold text-white shadow-brand-glow-sm"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> Salvar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingHeader(false)}
                  className="taste-btn inline-flex items-center gap-1.5 rounded-md bg-bg-hover px-3.5 py-1.5 text-xs text-ink-secondary hover:text-ink-primary"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" /> Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl font-bold tracking-tight text-ink-primary truncate">
                  {playlist.name}
                </h2>
                <span className="rounded-full bg-accent/15 border border-accent/30 px-3 py-0.5 text-xs font-mono tabular-nums font-bold text-accent-text shrink-0">
                  {playlist.tracks.length} {playlist.tracks.length === 1 ? 'faixa' : 'faixas'}
                </span>
              </div>
              <p className="text-xs text-ink-secondary">
                {playlist.description || 'Arraste as faixas para reordenar a sequência de reprodução.'}
              </p>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPlayPlaylist(playlist, 0)}
              disabled={playlist.tracks.length === 0}
              className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-5 py-2.5 text-xs disabled:opacity-40 shadow-brand-glow-sm"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
              Tocar playlist
            </button>

            <button
              type="button"
              onClick={() => {
                setName(playlist.name);
                setDescription(playlist.description);
                setEditingHeader(true);
              }}
              className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-base hover:bg-bg-hover px-3.5 py-2.5 text-xs text-ink-primary"
              title="Renomear playlist"
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              Renomear
            </button>

            <button
              type="button"
              onClick={handleDuplicate}
              className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-bg-base hover:bg-bg-hover px-3.5 py-2.5 text-xs text-ink-primary"
              title="Duplicar playlist"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Duplicar
            </button>

            <button
              type="button"
              onClick={handleDeletePlaylist}
              aria-label={`Excluir playlist ${playlist.name}`}
              className="taste-btn inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 hover:bg-accent/20 px-3.5 py-2.5 text-xs text-accent-text"
              title="Excluir playlist"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Add track from library or import YouTube link */}
        <div className="mt-5 pt-5 border-t border-border-subtle space-y-3">
          {importError && (
            <div
              role="alert"
              className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs text-ink-primary"
            >
              {importError}
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Selecionar faixa da biblioteca para adicionar"
              value={selectedAddTrackId}
              onChange={(e) => setSelectedAddTrackId(e.target.value)}
              className="flex-1 rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-xs text-ink-primary focus:border-accent"
            >
              <option value="">+ Selecionar faixa da biblioteca para incluir...</option>
              {allTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.sourceType.toUpperCase()}] {t.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddTrack}
              disabled={!selectedAddTrackId}
              className="taste-btn rounded-lg bg-bg-hover hover:bg-accent hover:text-white text-ink-primary font-semibold px-4 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Adicionar
            </button>
          </div>

          <form onSubmit={handleImportYouTubeUrl} className="flex items-center gap-2.5">
            <input
              type="text"
              aria-label="Link de vídeo ou playlist do YouTube"
              value={ytImportUrl}
              onChange={(e) => setYtImportUrl(e.target.value)}
              placeholder="Cole link de vídeo ou playlist do YouTube (music.youtube.com/playlist?list=...)"
              className="flex-1 rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={!ytImportUrl.trim() || importingYt}
              className="taste-btn rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-5 py-2.5 text-xs inline-flex items-center justify-center gap-2 disabled:opacity-40 shadow-brand-glow-sm"
            >
              <Youtube className="w-4 h-4" aria-hidden="true" />
              {importingYt ? 'Importando...' : 'Importar do YouTube'}
            </button>
          </form>
        </div>
      </div>

      {/* Draggable Track Queue */}
      {playlist.tracks.length === 0 ? (
        <div className="rounded-xl border border-border-default bg-bg-surface p-12 text-center">
          <Music className="w-8 h-8 text-ink-muted mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm text-ink-primary font-semibold">Playlist vazia</p>
          <p className="text-xs text-ink-secondary mt-1">
            Adicione faixas da biblioteca ou cole links do YouTube para compor a playlist.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {playlist.tracks.map((track, idx) => {
            const isPlayingThis = currentTrackId === track.id;
            const isDragOver = dragOverIndex === idx;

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
                className={`taste-card rounded-xl border p-3.5 flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing ${
                  isDragOver
                    ? 'border-accent bg-accent/20'
                    : isPlayingThis
                    ? 'border-accent bg-accent/10 shadow-brand-glow-sm'
                    : 'border-border-subtle bg-bg-surface hover:border-border-strong'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <GripVertical className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                  <span className="w-6 text-xs font-mono tabular-nums text-ink-secondary text-center shrink-0">
                    {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPlayPlaylist(playlist, idx)}
                    aria-label={`Tocar a partir da faixa ${track.title}`}
                    className={`taste-btn w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                      isPlayingThis
                        ? 'bg-accent text-white shadow-brand-glow-sm'
                        : 'bg-bg-hover text-ink-primary hover:bg-accent hover:text-white'
                    }`}
                    title="Tocar a partir desta faixa"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink-primary truncate">
                        {track.title}
                      </span>
                      {track.sourceType === 'youtube' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border border-accent/35 bg-accent/10 text-accent-text">
                          <Youtube className="w-3 h-3" aria-hidden="true" /> YT
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-border-default bg-bg-base text-ink-secondary">
                          MP3
                        </span>
                      )}
                    </div>
                    {track.tags.length > 0 && (
                      <div className="text-[11px] text-ink-secondary truncate mt-0.5">
                        {track.tags.map((t) => `#${t}`).join('  ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReorder(idx, idx - 1)}
                    disabled={idx === 0}
                    aria-label={`Mover ${track.title} para cima`}
                    className="taste-btn p-1.5 rounded-md text-ink-secondary hover:bg-bg-hover hover:text-ink-primary disabled:opacity-25"
                    title="Mover para cima"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReorder(idx, idx + 1)}
                    disabled={idx === playlist.tracks.length - 1}
                    aria-label={`Mover ${track.title} para baixo`}
                    className="taste-btn p-1.5 rounded-md text-ink-secondary hover:bg-bg-hover hover:text-ink-primary disabled:opacity-25"
                    title="Mover para baixo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAtIndex(idx)}
                    aria-label={`Remover ${track.title} da playlist`}
                    className="taste-btn p-1.5 rounded-md text-ink-secondary hover:bg-accent/20 hover:text-accent-text"
                    title="Remover faixa da playlist"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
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

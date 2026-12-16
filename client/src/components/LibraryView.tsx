import React, { useState, useRef } from 'react';
import {
  Upload,
  Youtube,
  Search,
  Play,
  Edit3,
  Trash2,
  Plus,
  Check,
  X,
  Tag,
  CloudRain,
  Music,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { Playlist, Track } from '../types';
import { api } from '../services/api';
import { CloudBackupPanel } from './CloudBackupPanel';
import { useFeedback } from './FeedbackContext';
import { containsEmoji, stripEmoji, stripEmojiInput } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';

interface Props {
  tracks: Track[];
  playlists: Playlist[];
  activeProfileId: string;
  activeProfileName?: string;
  maxUploadMb: number;
  storageProvider?: 'local' | 's3';
  ephemeralStorage?: boolean;
  currentTrackId: string | null;
  activeAmbientTrackId?: string | null;
  onPlayTrack: (track: Track) => void;
  onSetAmbientTrack?: (track: Track) => void;
  onRefreshData: () => Promise<void>;
}

function getAudioDurationFromFile(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const cleanup = () => {
      URL.revokeObjectURL(url);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      resolve(d);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

export const LibraryView: React.FC<Props> = ({
  tracks,
  playlists,
  activeProfileId,
  activeProfileName,
  maxUploadMb,
  storageProvider = 'local',
  ephemeralStorage,
  currentTrackId,
  activeAmbientTrackId,
  onPlayTrack,
  onSetAmbientTrack,
  onRefreshData,
}) => {
  const { confirm, toast } = useFeedback();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'mp3' | 'youtube' | 'ambient'>('all');
  const [selectedTag, setSelectedTag] = useState<string>('');

  // Upload state
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadAsAmbient, setUploadAsAmbient] = useState(false);
  const [uploadTags, setUploadTags] = useState('rpg, trilha');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // YouTube state
  const [ytUrl, setYtUrl] = useState('');
  const [ytCustomTitle, setYtCustomTitle] = useState('');
  const [ytTags, setYtTags] = useState('youtube, rpg');
  const [addingYt, setAddingYt] = useState(false);

  // Feedback banners
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Inline track editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editAmbient, setEditAmbient] = useState(false);
  const [emojiStrippedHint, setEmojiStrippedHint] = useState(false);

  // Add to playlist dropdown
  const [addingToPlaylistTrackId, setAddingToPlaylistTrackId] = useState<string | null>(null);

  const showEphemeralUploadNotice = storageProvider === 'local' || Boolean(ephemeralStorage);
  const safeProfileName = stripEmoji(activeProfileName) || 'atual';

  const allTags = Array.from(new Set(tracks.flatMap((t) => t.tags))).sort();

  const filteredTracks = tracks.filter((t) => {
    if (filterType === 'mp3' && t.sourceType !== 'mp3') return false;
    if (filterType === 'youtube' && t.sourceType !== 'youtube') return false;
    if (filterType === 'ambient' && !t.isAmbient) return false;
    if (selectedTag && !t.tags.includes(selectedTag)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = stripEmoji(t.title).toLowerCase().includes(q);
      const matchTag = t.tags.some((tg) => stripEmoji(tg).toLowerCase().includes(q));
      return matchTitle || matchTag;
    }
    return true;
  });

  const handleSafeInput = (raw: string, setter: (v: string) => void) => {
    if (containsEmoji(raw)) {
      setEmojiStrippedHint(true);
      setter(stripEmojiInput(raw));
    } else {
      setter(raw);
    }
  };

  const handleFilesUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const file = fileList[0];
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['mp3', 'm4a', 'wav', 'aac', 'ogg'];
    if (!allowedExts.includes(ext)) {
      setErrorMsg(
        `Arquivo "${file.name}" recusado: apenas arquivos de áudio .mp3, .m4a (ou .wav/.aac/.ogg) são aceitos.`
      );
      return;
    }

    const maxBytes = maxUploadMb * 1024 * 1024;
    if (file.size > maxBytes) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setErrorMsg(
        `O arquivo "${file.name}" (${sizeMb} MB) excede o limite máximo de ${maxUploadMb} MB.`
      );
      return;
    }

    setUploading(true);
    try {
      const durationSec = await getAudioDurationFromFile(file);
      const tags = uploadTags
        .split(',')
        .map((s) => stripEmoji(s))
        .filter(Boolean);
      const { track } = await api.uploadMp3(file, {
        tags,
        isAmbient: uploadAsAmbient,
        durationSec,
      });

      await onRefreshData();
      setSuccessMsg(`Faixa "${stripEmoji(track.title)}" enviada com sucesso.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao fazer upload do arquivo.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim()) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setAddingYt(true);

    try {
      const tags = ytTags
        .split(',')
        .map((s) => stripEmoji(s))
        .filter(Boolean);
      const cleanedTitle = stripEmoji(ytCustomTitle);
      const res = await api.addYouTubeTrack({
        url: ytUrl.trim(),
        title: cleanedTitle || undefined,
        tags,
        profileId: activeProfileId,
      });

      await onRefreshData();

      if (res.isPlaylistImport && res.tracks) {
        setSuccessMsg(
          `Playlist "${stripEmoji(res.playlist?.name)}" importada no perfil ${safeProfileName} com ${res.tracks.length} faixas.`
        );
      } else if (res.track) {
        setSuccessMsg(`Faixa do YouTube "${stripEmoji(res.track.title)}" adicionada.`);
      } else {
        setSuccessMsg('Mídia importada com sucesso.');
      }

      setYtUrl('');
      setYtCustomTitle('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao importar do YouTube.');
    } finally {
      setAddingYt(false);
    }
  };

  const startEditing = (track: Track) => {
    setEditingId(track.id);
    setEditTitle(stripEmoji(track.title));
    setEditTags(track.tags.map((tg) => stripEmoji(tg)).join(', '));
    setEditAmbient(track.isAmbient);
    setEmojiStrippedHint(false);
  };

  const saveEdit = async (trackId: string) => {
    try {
      const tags = editTags
        .split(',')
        .map((s) => stripEmoji(s))
        .filter(Boolean);
      await api.updateTrack(trackId, {
        title: stripEmoji(editTitle),
        tags,
        isAmbient: editAmbient,
      });
      await onRefreshData();
      setEditingId(null);
      setEmojiStrippedHint(false);
      setSuccessMsg('Faixa atualizada com sucesso.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar faixa.');
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    const safeTitle = stripEmoji(track.title) || 'esta faixa';
    const ok = await confirm({
      title: 'Remover faixa da biblioteca',
      message: `Deseja realmente remover a faixa "${safeTitle}" da biblioteca?`,
      confirmLabel: 'Remover faixa',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteTrack(track.id);
      await onRefreshData();
      setSuccessMsg(`Faixa "${safeTitle}" removida.`);
      toast(`Faixa "${safeTitle}" removida.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir faixa.';
      setErrorMsg(msg);
      toast(msg, 'error');
    }
  };

  const handleQuickAddToPlaylist = async (playlistId: string, trackId: string) => {
    try {
      setAddingToPlaylistTrackId(null);
      await api.addTrackToPlaylist(playlistId, trackId);
      await onRefreshData();
      setSuccessMsg('Faixa adicionada à playlist.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao adicionar faixa na playlist.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Cabecalho */}
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl xl:text-4xl uppercase tracking-wide text-ink-primary leading-none">
          Biblioteca de Áudio
        </h1>
        <p className="text-sm text-ink-muted">
          Envie arquivos MP3/M4A ou importe links e playlists do YouTube para usar em qualquer perfil de mestre.
        </p>
      </div>

      {/* Alertas */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-sharp border border-dashed border-border-strong bg-bg-surface px-4 py-3 text-xs text-ink-primary"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dispensar mensagem de erro"
            className="text-ink-muted hover:text-ink-primary"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-sharp border border-border-strong bg-bg-surface px-4 py-3 text-xs text-ink-primary"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dispensar mensagem de sucesso"
            className="text-ink-muted hover:text-ink-primary"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Ingestao dupla: Upload MP3 + YouTube */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Upload MP3/M4A */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFilesUpload(e.dataTransfer.files);
          }}
          className={`ui-transition rounded-sharp border border-dashed p-6 flex flex-col justify-between gap-4 ${
            isDragging
              ? 'border-border-strong bg-bg-surface-2'
              : 'border-border-default bg-bg-surface hover:border-border-strong'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                <Upload className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Upload de áudio (MP3 / M4A)</span>
              </h2>
              <span className="text-xs tabular-nums px-2 py-0.5 rounded-sharp bg-bg-base border border-border-default text-ink-muted">
                Máx. {maxUploadMb} MB
              </span>
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              Arraste arquivos de áudio para cá. Reproduzidos com streaming HTTP direto e suporte a crossfade duplo.
            </p>

            {showEphemeralUploadNotice && (
              <div className="rounded-sharp border border-dashed border-border-default bg-bg-base px-3 py-2 text-xs text-ink-muted flex items-start gap-2">
                <AlertTriangle
                  className="w-3.5 h-3.5 text-ink-primary shrink-0 mt-0.5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>
                  Armazenamento local temporário: arquivos enviados somem quando o servidor hiberna. Use links do YouTube ou configure S3/R2 para persistência.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <input
                type="text"
                aria-label="Tags iniciais do arquivo MP3"
                value={uploadTags}
                onChange={(e) => handleSafeInput(e.target.value, setUploadTags)}
                placeholder="Tags (ex.: floresta, combate, épico)"
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
              />
              <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadAsAmbient}
                  onChange={(e) => setUploadAsAmbient(e.target.checked)}
                  className="rounded-sharp border-border-default bg-bg-base accent-white"
                />
                <span>Marcar como som ambiente em loop (chuva, vento, fogueira)</span>
              </label>
            </div>
          </div>

          <div className="pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.m4a,.wav,.aac,.ogg,audio/*"
              onChange={(e) => handleFilesUpload(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="btn-outline w-full py-2.5 text-xs uppercase"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{uploading ? 'Enviando arquivo...' : 'Selecionar arquivo de áudio'}</span>
            </button>
          </div>
        </div>

        {/* YouTube / YouTube Music */}
        <form
          onSubmit={handleAddYouTube}
          className="rounded-sharp border border-border-default bg-bg-surface p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                <Youtube className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>YouTube e YouTube Music</span>
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-sharp bg-bg-base border border-border-default text-ink-muted">
                IFrame API
              </span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Cole um vídeo ou link de playlist inteira. Playlists são criadas automaticamente no perfil{' '}
              <strong className="text-ink-primary font-medium">{safeProfileName}</strong>.
            </p>

            <div className="space-y-2.5 pt-1">
              <input
                type="text"
                aria-label="URL do vídeo ou playlist do YouTube"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=... ou playlist?list=..."
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="Título personalizado opcional"
                  value={ytCustomTitle}
                  onChange={(e) => handleSafeInput(e.target.value, setYtCustomTitle)}
                  placeholder="Título opcional"
                  className="rounded-sharp border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
                />
                <input
                  type="text"
                  aria-label="Tags da faixa do YouTube"
                  value={ytTags}
                  onChange={(e) => handleSafeInput(e.target.value, setYtTags)}
                  placeholder="Tags (ex.: taverna)"
                  className="rounded-sharp border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
                />
              </div>
              {emojiStrippedHint && (
                <p className="text-xs text-ink-dim">
                  Emojis não são suportados nos títulos/tags e foram removidos.
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={addingYt || !ytUrl.trim()}
            className="btn-primary w-full py-2.5 text-xs uppercase"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{addingYt ? 'Importando...' : 'Adicionar link ou playlist'}</span>
          </button>
        </form>
      </div>

      {/* Painel de Backup na Nuvem e JSON */}
      <CloudBackupPanel onRefreshData={onRefreshData} />

      {/* Busca e filtros */}
      <section className="divider-dotted pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[260px]">
            <Search
              className="w-4 h-4 text-ink-dim absolute left-3.5 top-1/2 -translate-y-1/2"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Buscar faixas por nome ou tag"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar faixas por título ou tag..."
              className="w-full rounded-sharp border border-border-default bg-bg-surface pl-10 pr-4 py-2 text-xs text-ink-primary placeholder-ink-dim focus:border-border-strong"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                ['all', `Todas (${tracks.length})`],
                ['mp3', 'MP3 / Local'],
                ['youtube', 'YouTube'],
                ['ambient', 'Ambiente'],
              ] as const
            ).map(([key, label]) => {
              const active = filterType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterType(key)}
                  aria-pressed={active}
                  className={`ui-transition rounded-sharp border px-3 py-2 text-xs ${
                    active
                      ? 'bg-accent text-accent-ink border-accent font-semibold'
                      : 'bg-bg-surface text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <Tag className="w-3.5 h-3.5 text-ink-dim mr-1" strokeWidth={1.5} aria-hidden="true" />
            <button
              type="button"
              onClick={() => setSelectedTag('')}
              className={`ui-transition rounded-sharp border px-2.5 py-1 text-xs ${
                selectedTag === ''
                  ? 'bg-accent text-accent-ink border-accent font-semibold'
                  : 'bg-bg-surface text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
              }`}
            >
              Todas as tags
            </button>
            {allTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? '' : tag)}
                  className={`ui-transition rounded-sharp border px-2.5 py-1 text-xs ${
                    active
                      ? 'bg-accent text-accent-ink border-accent font-semibold'
                      : 'bg-bg-surface text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
                  }`}
                >
                  #{stripEmoji(tag)}
                </button>
              );
            })}
          </div>
        )}

        {/* Lista de faixas */}
        <div className="rounded-sharp border border-border-default bg-bg-surface divide-y divide-border-default">
          {filteredTracks.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Music className="w-7 h-7 text-ink-dim mx-auto" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-ink-primary">
                Nenhuma faixa encontrada
              </p>
              <p className="text-xs text-ink-muted">
                Ajuste o filtro acima ou importe uma nova faixa.
              </p>
            </div>
          ) : (
            filteredTracks.map((track) => {
              const isPlayingThis = currentTrackId === track.id;
              const isEditingThis = editingId === track.id;
              const safeTitle = stripEmoji(track.title) || 'Faixa sem título';

              return (
                <div
                  key={track.id}
                  className={`ui-transition px-4 py-3 flex items-center justify-between gap-4 ${
                    isPlayingThis ? 'bg-bg-surface-2' : 'hover:bg-bg-surface-2'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      aria-label={`Tocar faixa ${safeTitle}`}
                      className={`ui-transition w-9 h-9 rounded-sharp border flex items-center justify-center shrink-0 ${
                        isPlayingThis
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-bg-base text-ink-primary border-border-default hover:border-border-strong'
                      }`}
                      title="Tocar agora na sala"
                    >
                      {isPlayingThis ? (
                        <EqualizerBars active={true} />
                      ) : (
                        <Play className="w-3.5 h-3.5 ml-0.5" strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>

                    {track.thumbnailUrl && (
                      <img
                        src={track.thumbnailUrl}
                        alt=""
                        className="w-12 h-9 rounded-sharp object-cover border border-border-default shrink-0 grayscale"
                      />
                    )}

                    {isEditingThis ? (
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2">
                        <input
                          type="text"
                          aria-label="Editar título da faixa"
                          value={editTitle}
                          onChange={(e) => handleSafeInput(e.target.value, setEditTitle)}
                          className="rounded-sharp border border-border-default bg-bg-base px-2.5 py-1.5 text-xs text-ink-primary focus:border-border-strong"
                        />
                        <input
                          type="text"
                          aria-label="Editar tags da faixa"
                          value={editTags}
                          onChange={(e) => handleSafeInput(e.target.value, setEditTags)}
                          placeholder="tags separadas por vírgula"
                          className="rounded-sharp border border-border-default bg-bg-base px-2.5 py-1.5 text-xs text-ink-primary focus:border-border-strong"
                        />
                        <label className="flex items-center gap-2 text-xs text-ink-muted">
                          <input
                            type="checkbox"
                            checked={editAmbient}
                            onChange={(e) => setEditAmbient(e.target.checked)}
                            className="accent-white"
                          />
                          <span>Som ambiente</span>
                        </label>
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-ink-primary truncate">
                            {safeTitle}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-sharp border border-border-default text-ink-dim shrink-0">
                            {track.sourceType === 'youtube' ? 'YouTube' : 'MP3'}
                          </span>
                          {track.isAmbient && (
                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-sharp border border-border-default text-ink-muted shrink-0">
                              <CloudRain className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                              Ambiente
                            </span>
                          )}
                        </div>
                        {track.tags.length > 0 && (
                          <div className="text-xs text-ink-dim truncate mt-0.5">
                            {track.tags.map((tg) => `#${stripEmoji(tg)}`).join('  ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Acoes por faixa */}
                  <div className="flex items-center gap-1.5 shrink-0 relative">
                    {isEditingThis ? (
                      <>
                        <button
                          type="button"
                          onClick={() => saveEdit(track.id)}
                          aria-label="Salvar alterações da faixa"
                          className="btn-primary px-2.5 py-1.5 text-xs"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancelar edição da faixa"
                          className="btn-outline px-2.5 py-1.5 text-xs"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <>
                        {onSetAmbientTrack && (
                          <button
                            type="button"
                            onClick={() => onSetAmbientTrack(track)}
                            aria-label={
                              activeAmbientTrackId === track.id
                                ? `${safeTitle} está ativa na camada ambiente`
                                : `Colocar ${safeTitle} na camada ambiente em loop`
                            }
                            aria-pressed={activeAmbientTrackId === track.id}
                            className={`ui-transition inline-flex items-center gap-1.5 rounded-sharp border px-2.5 py-1.5 text-xs ${
                              activeAmbientTrackId === track.id
                                ? 'bg-accent text-accent-ink border-accent font-semibold'
                                : 'bg-transparent text-ink-primary border-border-default hover:border-border-strong hover:bg-bg-surface-2'
                            }`}
                            title="Usar esta música na camada ambiente em loop"
                          >
                            <CloudRain className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                            <span>
                              {activeAmbientTrackId === track.id ? 'No ambiente' : 'Ambiente'}
                            </span>
                          </button>
                        )}

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setAddingToPlaylistTrackId(
                                addingToPlaylistTrackId === track.id ? null : track.id
                              )
                            }
                            aria-label={`Adicionar ${safeTitle} a uma playlist`}
                            className="btn-outline px-2.5 py-1.5 text-xs"
                            title="Adicionar a uma playlist"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                            <span>Playlist</span>
                          </button>
                          {addingToPlaylistTrackId === track.id && (
                            <div className="absolute right-0 mt-1.5 w-56 rounded-sharp border border-border-strong bg-bg-surface py-1 z-30">
                              {playlists.length === 0 ? (
                                <p className="px-3 py-2 text-xs text-ink-muted">
                                  Nenhuma playlist neste perfil.
                                </p>
                              ) : (
                                playlists.map((pl) => (
                                  <button
                                    key={pl.id}
                                    type="button"
                                    onClick={() => handleQuickAddToPlaylist(pl.id, track.id)}
                                    className="ui-transition w-full text-left px-3 py-2 text-xs text-ink-primary hover:bg-accent hover:text-accent-ink truncate"
                                  >
                                    {stripEmoji(pl.name)}
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => startEditing(track)}
                          aria-label={`Editar faixa ${safeTitle}`}
                          className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-base"
                          title="Editar faixa"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteTrack(track)}
                          aria-label={`Remover faixa ${safeTitle}`}
                          className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-base"
                          title="Remover faixa"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};

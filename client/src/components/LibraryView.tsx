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

interface Props {
  tracks: Track[];
  playlists: Playlist[];
  activeProfileId: string;
  activeProfileName?: string;
  maxUploadMb: number;
  storageProvider?: 'local' | 's3';
  ephemeralStorage?: boolean;
  currentTrackId: string | null;
  onPlayTrack: (track: Track) => void;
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
  onPlayTrack,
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

  // Add to playlist dropdown
  const [addingToPlaylistTrackId, setAddingToPlaylistTrackId] = useState<string | null>(null);

  const showEphemeralUploadNotice = storageProvider === 'local' || Boolean(ephemeralStorage);

  const allTags = Array.from(new Set(tracks.flatMap((t) => t.tags))).sort();

  const filteredTracks = tracks.filter((t) => {
    if (filterType === 'mp3' && t.sourceType !== 'mp3') return false;
    if (filterType === 'youtube' && t.sourceType !== 'youtube') return false;
    if (filterType === 'ambient' && !t.isAmbient) return false;
    if (selectedTag && !t.tags.includes(selectedTag)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = t.title.toLowerCase().includes(q);
      const matchTag = t.tags.some((tg) => tg.toLowerCase().includes(q));
      return matchTitle || matchTag;
    }
    return true;
  });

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
        .map((s) => s.trim())
        .filter(Boolean);
      const { track } = await api.uploadMp3(file, {
        tags,
        isAmbient: uploadAsAmbient,
        durationSec,
      });

      await onRefreshData();
      setSuccessMsg(`Faixa "${track.title}" enviada com sucesso!`);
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
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.addYouTubeTrack({
        url: ytUrl.trim(),
        title: ytCustomTitle.trim() || undefined,
        tags,
        profileId: activeProfileId,
      });

      await onRefreshData();

      if (res.isPlaylistImport && res.tracks) {
        setSuccessMsg(
          `Playlist "${res.playlist?.name}" importada no perfil ${activeProfileName || 'atual'} com ${res.tracks.length} faixas!`
        );
      } else if (res.track) {
        setSuccessMsg(`Faixa do YouTube "${res.track.title}" adicionada!`);
      } else {
        setSuccessMsg('Mídia importada com sucesso!');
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
    setEditTitle(track.title);
    setEditTags(track.tags.join(', '));
    setEditAmbient(track.isAmbient);
  };

  const saveEdit = async (trackId: string) => {
    try {
      const tags = editTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateTrack(trackId, {
        title: editTitle.trim(),
        tags,
        isAmbient: editAmbient,
      });
      await onRefreshData();
      setEditingId(null);
      setSuccessMsg('Faixa atualizada com sucesso!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar faixa.');
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    const ok = await confirm({
      title: 'Remover faixa da biblioteca',
      message: `Deseja realmente remover a faixa "${track.title}" da biblioteca?`,
      confirmLabel: 'Remover faixa',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteTrack(track.id);
      await onRefreshData();
      setSuccessMsg(`Faixa "${track.title}" removida.`);
      toast(`Faixa "${track.title}" removida.`, 'success');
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
      setSuccessMsg('Faixa adicionada à playlist!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao adicionar faixa na playlist.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-accent/40 bg-accent/10 px-5 py-3.5 text-xs text-ink-primary"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-accent-text shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dispensar mensagem de erro"
            className="taste-btn text-ink-secondary hover:text-ink-primary"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-status-ok/40 bg-status-ok/10 px-5 py-3.5 text-xs text-emerald-200"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-status-ok shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dispensar mensagem de sucesso"
            className="taste-btn text-emerald-300 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Dual Ingestion Cards: MP3 Drag-and-Drop & YouTube Embed Link */}
      <div className="grid grid-cols-2 gap-5">
        {/* MP3 Upload Card */}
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
          className={`taste-card rounded-xl border-2 border-dashed p-6 flex flex-col justify-between gap-4 ${
            isDragging
              ? 'border-accent bg-accent/10 shadow-brand-glow-sm'
              : 'border-border-default bg-bg-surface hover:border-border-strong'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-accent-text font-bold text-sm">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload de Áudio (MP3 / M4A)</span>
              </div>
              <span className="text-xs font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-bg-base border border-border-default text-ink-secondary">
                Máx. {maxUploadMb} MB
              </span>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Arraste e solte seus arquivos de áudio aqui. Executado com streaming HTTP direto e suporte a crossfade duplo.
            </p>

            {showEphemeralUploadNotice && (
              <div className="flex items-start gap-2 rounded-lg border border-status-warn/35 bg-status-warn/10 px-3 py-2 text-xs text-amber-200 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-status-warn shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Armazenamento local temporário:</strong> arquivos MP3/M4A enviados podem ser apagados quando o servidor reiniciar por inatividade. Para trilhas permanentes, prefira links do YouTube ou configure S3/R2.
                </span>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                aria-label="Tags para o arquivo enviado"
                value={uploadTags}
                onChange={(e) => setUploadTags(e.target.value)}
                placeholder="Tags (ex.: combate, taverna)"
                className="flex-1 min-w-[140px] rounded-lg border border-border-default bg-bg-base px-3.5 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
              />
              <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadAsAmbient}
                  onChange={(e) => setUploadAsAmbient(e.target.checked)}
                  className="rounded"
                />
                <span>Camada ambiente (loop)</span>
              </label>
            </div>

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
              className="taste-btn w-full rounded-lg bg-ink-primary hover:bg-white text-bg-base font-bold py-2.5 text-xs flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm"
            >
              <Upload className="w-4 h-4 text-bg-base" aria-hidden="true" />
              {uploading ? 'Enviando e validando...' : 'Selecionar arquivo do computador'}
            </button>
          </div>
        </div>

        {/* YouTube Ingestion Card */}
        <form
          onSubmit={handleAddYouTube}
          className="taste-card rounded-xl border border-border-default bg-bg-surface p-6 flex flex-col justify-between space-y-4"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2.5 text-accent-text font-bold text-sm">
                <Youtube className="w-4 h-4" aria-hidden="true" />
                <span>YouTube & YouTube Music</span>
              </div>
              <span className="text-[11px] font-mono rounded-full bg-accent/15 text-accent-text px-2.5 py-0.5 border border-accent/30">
                Persistido na nuvem
              </span>
            </div>
            <p className="text-xs text-ink-secondary mb-4 leading-relaxed">
              Cole o link de uma música ou playlist do YouTube/YT Music. O importador mapeia faixas e títulos automaticamente.
            </p>

            <div className="space-y-2.5">
              <input
                type="text"
                aria-label="Link do YouTube ou YouTube Music"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://music.youtube.com/playlist?list=... ou https://youtu.be/..."
                className="w-full rounded-lg border border-border-default bg-bg-base px-3.5 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="Nome customizado opcional"
                  value={ytCustomTitle}
                  onChange={(e) => setYtCustomTitle(e.target.value)}
                  placeholder="Nome customizado (opcional)"
                  className="rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
                />
                <input
                  type="text"
                  aria-label="Tags da faixa do YouTube"
                  value={ytTags}
                  onChange={(e) => setYtTags(e.target.value)}
                  placeholder="Tags (ex.: taverna, calmo)"
                  className="rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={addingYt}
            className="taste-btn w-full rounded-lg bg-accent hover:bg-accent-hover text-white font-bold py-2.5 text-xs flex items-center justify-center gap-2 shadow-brand-glow-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {addingYt ? 'Importando do YouTube...' : 'Adicionar faixa ou playlist'}
          </button>
        </form>
      </div>

      {/* Cloud Persistence (Upstash Redis) & Manual JSON Export/Import */}
      <CloudBackupPanel onRefreshData={onRefreshData} />

      {/* Search & Filter Controls */}
      <div className="flex items-center justify-between gap-3 bg-bg-surface border border-border-default rounded-xl p-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Buscar faixas por título ou tag"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por título ou tag..."
            className="w-full rounded-lg border border-border-default bg-bg-base pl-9 pr-4 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'mp3', label: 'MP3 / M4A' },
              { id: 'youtube', label: 'YouTube' },
              { id: 'ambient', label: 'Ambiente' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              aria-pressed={filterType === tab.id}
              className={`taste-btn px-3 py-1.5 rounded-md text-xs font-semibold ${
                filterType === tab.id
                  ? 'bg-accent text-white shadow-brand-glow-sm'
                  : 'bg-bg-elevated text-ink-secondary hover:text-ink-primary hover:bg-bg-hover'
              }`}
            >
              {tab.label}
            </button>
          ))}

          {allTags.length > 0 && (
            <select
              aria-label="Filtrar por tag"
              value={selectedTag}
              onChange={(e) => setSelectedTag(e.target.value)}
              className="rounded-md border border-border-default bg-bg-elevated px-3 py-1.5 text-xs text-ink-secondary focus:border-accent"
            >
              <option value="">Todas as tags</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Track List */}
      {filteredTracks.length === 0 ? (
        <div className="rounded-xl border border-border-default bg-bg-surface p-12 text-center">
          <Music className="w-8 h-8 text-ink-muted mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm text-ink-primary font-semibold">Nenhuma faixa encontrada</p>
          <p className="text-xs text-ink-secondary mt-1">
            Envie um arquivo de áudio ou importe uma trilha do YouTube nos painéis acima.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTracks.map((track) => {
            const isCurrent = currentTrackId === track.id;
            const isEditing = editingId === track.id;

            return (
              <div
                key={track.id}
                className={`taste-card rounded-xl border p-3 flex items-center justify-between gap-3 ${
                  isCurrent
                    ? 'border-accent bg-accent/10 shadow-brand-glow-sm'
                    : 'border-border-subtle bg-bg-surface hover:border-border-strong'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    aria-label={`Tocar faixa ${track.title}`}
                    className={`taste-btn w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                      isCurrent
                        ? 'bg-accent text-white shadow-brand-glow-sm'
                        : 'bg-bg-hover text-ink-primary hover:bg-accent hover:text-white'
                    }`}
                    title="Tocar faixa agora"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                  </button>

                  {track.thumbnailUrl ? (
                    <img
                      src={track.thumbnailUrl}
                      alt={`Miniatura de ${track.title}`}
                      className="w-12 h-9 object-cover rounded-lg border border-border-default shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-9 rounded-lg bg-bg-base border border-border-default flex items-center justify-center shrink-0">
                      {track.isAmbient ? (
                        <CloudRain className="w-4 h-4 text-ink-secondary" aria-hidden="true" />
                      ) : (
                        <Music className="w-4 h-4 text-accent-text" aria-hidden="true" />
                      )}
                    </div>
                  )}

                  {isEditing ? (
                    <div className="flex-1 grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        aria-label="Editar título da faixa"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="rounded-md border border-border-default bg-bg-base px-3 py-1.5 text-xs text-ink-primary focus:border-accent"
                        placeholder="Título da faixa"
                      />
                      <input
                        type="text"
                        aria-label="Editar tags da faixa"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        className="rounded-md border border-border-default bg-bg-base px-3 py-1.5 text-xs text-ink-secondary focus:border-accent"
                        placeholder="Tags (separadas por vírgula)"
                      />
                      <label className="flex items-center gap-2 text-xs text-ink-secondary col-span-2">
                        <input
                          type="checkbox"
                          checked={editAmbient}
                          onChange={(e) => setEditAmbient(e.target.checked)}
                          className="rounded"
                        />
                        Disponível como som ambiente (loop)
                      </label>
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-ink-primary truncate">
                          {track.title}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                            track.sourceType === 'youtube'
                              ? 'border-accent/40 bg-accent/15 text-accent-text'
                              : 'border-border-default bg-bg-base text-ink-secondary'
                          }`}
                        >
                          {track.sourceType === 'youtube'
                            ? 'YouTube'
                            : track.originalFilename?.toLowerCase().endsWith('.m4a') ||
                              track.tags.includes('m4a')
                            ? 'M4A'
                            : 'MP3'}
                        </span>
                        {track.isAmbient && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-status-info/35 bg-status-info/10 text-status-info">
                            Loop
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {track.tags.map((tg) => (
                          <span
                            key={tg}
                            className="inline-flex items-center gap-1 text-[11px] text-ink-secondary bg-bg-base px-2 py-0.5 rounded-md border border-border-subtle"
                          >
                            <Tag className="w-2.5 h-2.5 text-ink-muted" aria-hidden="true" />
                            {tg}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => saveEdit(track.id)}
                        aria-label="Salvar alterações da faixa"
                        className="taste-btn rounded-md bg-status-ok/20 border border-status-ok/40 p-1.5 text-emerald-300 hover:bg-status-ok/30"
                        title="Salvar"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancelar edição da faixa"
                        className="taste-btn rounded-md bg-bg-hover p-1.5 text-ink-secondary hover:text-ink-primary"
                        title="Cancelar"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      {/* Add to Playlist menu */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setAddingToPlaylistTrackId(
                              addingToPlaylistTrackId === track.id ? null : track.id
                            )
                          }
                          aria-expanded={addingToPlaylistTrackId === track.id}
                          aria-label={`Adicionar ${track.title} a uma playlist`}
                          className="taste-btn rounded-md border border-border-default bg-bg-elevated px-2.5 py-1.5 text-xs text-ink-secondary hover:border-accent hover:text-ink-primary flex items-center gap-1"
                          title="Adicionar a uma playlist"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Playlist</span>
                        </button>

                        {addingToPlaylistTrackId === track.id && (
                          <div className="absolute right-0 mt-1 w-56 rounded-lg border border-border-default bg-bg-surface shadow-card-elevated py-1.5 z-30">
                            <div className="px-3 py-1 text-xs font-semibold text-ink-secondary border-b border-border-subtle">
                              Adicionar em ({activeProfileName || 'perfil ativo'}):
                            </div>
                            {playlists.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-ink-muted">
                                Nenhuma playlist neste perfil.
                              </div>
                            ) : (
                              playlists.map((pl) => (
                                <button
                                  key={pl.id}
                                  type="button"
                                  onClick={() => handleQuickAddToPlaylist(pl.id, track.id)}
                                  className="taste-btn w-full text-left px-3 py-1.5 text-xs text-ink-primary hover:bg-accent/20 hover:text-white truncate"
                                >
                                  {pl.name}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => startEditing(track)}
                        aria-label={`Editar faixa ${track.title}`}
                        className="taste-btn rounded-md p-1.5 text-ink-secondary hover:bg-bg-hover hover:text-ink-primary"
                        title="Renomear ou editar tags"
                      >
                        <Edit3 className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTrack(track)}
                        aria-label={`Excluir faixa ${track.title}`}
                        className="taste-btn rounded-md p-1.5 text-ink-secondary hover:bg-accent/20 hover:text-accent-text"
                        title="Excluir faixa"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

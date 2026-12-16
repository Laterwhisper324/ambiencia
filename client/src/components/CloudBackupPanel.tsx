import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { api, type CloudSyncStatus } from '../services/api';
import { useFeedback } from './FeedbackContext';

interface Props {
  onRefreshData: () => Promise<void>;
}

export const CloudBackupPanel: React.FC<Props> = ({ onRefreshData }) => {
  const { confirm } = useFeedback();
  const [status, setStatus] = useState<CloudSyncStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await api.getBackupStatus();
      setStatus(res.status);
    } catch {
      // Non-fatal
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
  }, []);

  const handleForceSync = async () => {
    setFeedback(null);
    setSyncing(true);
    try {
      const res = await api.forceCloudSync();
      setStatus(res.status);
      setFeedback({
        type: 'success',
        text: `Sincronizado na nuvem (${res.status.counts.profiles} perfis, ${res.status.counts.linkTracks} links, ${res.status.counts.playlists} playlists, ${res.status.counts.scenes} cenas).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao sincronizar com a nuvem.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = async () => {
    setFeedback(null);
    setExporting(true);
    try {
      const { snapshot } = await api.exportBackupJson();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateSlug = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `ambiencia-backup-${dateSlug}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setFeedback({
        type: 'success',
        text: `Backup exportado: ${snapshot.profiles.length} perfis, ${snapshot.tracks.length} links, ${snapshot.playlists.length} playlists e ${snapshot.scenes.length} cenas.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao exportar backup JSON.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (importMode === 'replace') {
      const ok = await confirm({
        title: 'Substituir dados atuais pelo backup JSON',
        message:
          'Modo SUBSTITUIR selecionado: isso substituirá todos os perfis, links, playlists e cenas atuais pelos dados deste arquivo JSON. Deseja continuar?',
        confirmLabel: 'Substituir tudo',
        danger: true,
      });
      if (!ok) {
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    }

    setFeedback(null);
    setImporting(true);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      const res = await api.importBackupJson(parsed, importMode);
      setStatus(res.status);
      await onRefreshData();

      const r = res.result;
      setFeedback({
        type: 'success',
        text:
          `Backup importado (${importMode === 'replace' ? 'substituído' : 'mesclado'}): ` +
          `${r.profilesRestored} perfis, ${r.tracksRestored} links, ${r.playlistsRestored} playlists, ${r.scenesRestored} cenas` +
          (res.syncedToCloud ? ' (salvo no Upstash Redis).' : '.'),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof SyntaxError
            ? 'O arquivo selecionado não é um JSON válido.'
            : err instanceof Error
            ? err.message
            : 'Erro ao importar backup JSON.',
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const formattedLastSync = status?.lastSyncAt
    ? new Date(status.lastSyncAt).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="rounded-sharp border border-border-default bg-bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center shrink-0 text-ink-primary">
            {status?.enabled ? (
              <Cloud className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <CloudOff className="w-4 h-4 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-sm font-semibold text-ink-primary">
                Persistência e backup de links
              </h3>
              {status ? (
                status.enabled ? (
                  <span className="inline-flex items-center gap-1.5 text-xs tabular-nums px-2 py-0.5 rounded-sharp bg-bg-base text-ink-primary border border-border-strong">
                    <span className="w-1.5 h-1.5 rounded-full bg-ink-primary" aria-hidden="true" />
                    Upstash Redis ativo{formattedLastSync ? ` (${formattedLastSync})` : ''}
                  </span>
                ) : (
                  <span className="text-xs px-2 py-0.5 rounded-sharp bg-bg-base text-ink-muted border border-dashed border-border-default">
                    Nuvem não configurada (backup JSON manual)
                  </span>
                )
              ) : (
                <span className="text-xs px-2 py-0.5 rounded-sharp bg-bg-base text-ink-dim border border-border-default">
                  {loadingStatus ? 'Verificando...' : 'Backup'}
                </span>
              )}
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              {status?.enabled
                ? `Perfis (${status.counts.profiles}), músicas por link (${status.counts.linkTracks}), playlists (${status.counts.playlists}) e cenas (${status.counts.scenes}) sincronizam automaticamente. Arquivos MP3/M4A locais não entram no backup.`
                : 'Configure UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN no Render para sincronização automática na nuvem, ou exporte e importe seu backup JSON.'}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {status?.enabled && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleForceSync}
              className="btn-outline px-3 py-2 text-xs uppercase"
              title="Forçar sincronização imediata com Upstash Redis"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="btn-outline px-3 py-2 text-xs uppercase"
            title="Baixar arquivo .json com perfis, links, playlists e cenas"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{exporting ? 'Exportando...' : 'Exportar JSON'}</span>
          </button>

          <div className="flex items-center rounded-sharp border border-border-default bg-bg-base overflow-hidden">
            <select
              aria-label="Modo de importação do backup JSON"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
              className="bg-transparent px-2.5 py-2 text-xs text-ink-muted border-r border-border-default"
              title="Modo de importação do JSON"
            >
              <option value="merge" className="bg-bg-surface text-ink-primary">
                Mesclar
              </option>
              <option value="replace" className="bg-bg-surface text-ink-primary">
                Substituir
              </option>
            </select>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="ui-transition px-3 py-2 text-xs uppercase font-medium text-ink-primary hover:bg-bg-surface-2 flex items-center gap-1.5 disabled:opacity-40"
              title="Restaurar perfis, links, playlists e cenas de um arquivo .json"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{importing ? 'Importando...' : 'Importar JSON'}</span>
            </button>
          </div>
        </div>
      </div>

      {status?.lastError && (
        <div
          role="alert"
          className="text-xs text-ink-primary bg-bg-base border border-dashed border-border-strong rounded-sharp px-3.5 py-2.5 flex items-center gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>Último aviso de sincronização: {status.lastError}</span>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-sharp px-3.5 py-2.5 text-xs bg-bg-base text-ink-primary border ${
            feedback.type === 'error'
              ? 'border-dashed border-border-strong'
              : 'border-border-strong'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="text-ink-muted hover:text-ink-primary"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};

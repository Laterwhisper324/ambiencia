import React from 'react';
import { Edit3, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { Playlist, RoomPlaybackState, SceneButton, Track } from '../types';
import { useFeedback } from './FeedbackContext';

interface Props {
  scenes: SceneButton[];
  playlists: Playlist[];
  tracks: Track[];
  roomState: RoomPlaybackState | null;
  activePlaylist: Playlist | null;
  isCrossfading: boolean;
  onCreateScene: () => void;
  onEditScene: (scene: SceneButton) => void;
  onDeleteScene: (scene: SceneButton) => Promise<void>;
  onTriggerScene: (sceneId: string) => void;
  onSelectTrack: (trackId: string) => void;
  onOpenPlaylistEditor: (playlistId: string) => void;
}

export const SceneGridView: React.FC<Props> = ({
  scenes,
  playlists,
  tracks,
  roomState,
  activePlaylist,
  isCrossfading,
  onCreateScene,
  onEditScene,
  onDeleteScene,
  onTriggerScene,
  onSelectTrack,
  onOpenPlaylistEditor,
}) => {
  const { confirm, toast } = useFeedback();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary flex items-center gap-3">
            <span>Painel de Cenas</span>
            {isCrossfading && (
              <span className="text-xs font-mono rounded-full bg-accent/20 border border-accent/40 text-ink-primary px-3 py-0.5">
                Crossfade ativo
              </span>
            )}
          </h1>
          <p className="text-xs text-ink-secondary mt-1">
            Dispare cenas no clique ou pelas teclas{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
              1
            </kbd>{' '}
            a{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
              9
            </kbd>
            , e use{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-bg-elevated border border-border-default font-mono text-ink-primary">
              Espaço
            </kbd>{' '}
            para pausar ou retomar.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateScene}
          className="taste-btn inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-hover text-white font-bold px-5 py-2.5 text-xs shadow-brand-glow"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Novo botão de cena
        </button>
      </div>

      {scenes.length === 0 ? (
        <div className="rounded-xl border border-border-default bg-bg-surface p-12 text-center">
          <Sparkles className="w-8 h-8 text-accent-text mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm text-ink-primary font-bold">Nenhum botão de cena cadastrado</p>
          <p className="text-xs text-ink-secondary mt-1">
            Crie botões como Floresta, Batalha ou Taverna para conduzir a atmosfera da sua mesa.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {scenes.map((scene, index) => {
            const isActive = roomState?.activeSceneId === scene.id && roomState?.isPlaying;
            const isSelectedScene = roomState?.activeSceneId === scene.id;
            const linkedPlaylist = playlists.find((p) => p.id === scene.playlistId);
            const linkedAmbient = tracks.find((t) => t.id === scene.ambientTrackId);
            const shortcut = scene.shortcutKey ?? (index < 9 ? index + 1 : null);

            return (
              <div
                key={scene.id}
                className={`taste-card group relative rounded-xl border-2 p-5 overflow-hidden ${
                  isActive
                    ? 'bg-accent/10 border-accent scene-active-glow'
                    : isSelectedScene
                    ? 'bg-bg-elevated border-accent'
                    : 'border-border-subtle bg-bg-surface hover:border-border-strong hover:bg-bg-elevated'
                }`}
              >
                <div
                  className="pointer-events-none absolute -right-6 -top-6 w-32 h-32 rounded-full blur-2xl opacity-15 group-hover:opacity-25 transition-opacity duration-200"
                  style={{ backgroundColor: scene.color || '#cc001e' }}
                  aria-hidden="true"
                />

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onTriggerScene(scene.id)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left rounded-lg"
                    aria-label={`Disparar cena ${scene.name}${
                      shortcut ? ` (atalho tecla ${shortcut})` : ''
                    }`}
                  >
                    <span
                      className="w-14 h-14 rounded-lg flex items-center justify-center text-3xl shrink-0 border border-border-default bg-bg-base"
                      aria-hidden="true"
                    >
                      {scene.emoji}
                    </span>
                    <span className="min-w-0 block">
                      <span className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-ink-primary truncate">
                          {scene.name}
                        </span>
                        {isActive && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent text-white shrink-0">
                            No ar
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-ink-secondary mt-0.5 truncate">
                        {linkedPlaylist ? linkedPlaylist.name : 'Sem playlist associada'}
                      </span>
                      {linkedAmbient && (
                        <span className="block text-xs text-accent-text mt-0.5 truncate font-medium">
                          Ambiente: {linkedAmbient.title}
                        </span>
                      )}
                    </span>
                  </button>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    {shortcut && (
                      <span
                        className="w-7 h-7 rounded-md border border-border-default bg-bg-base text-xs font-mono font-bold text-ink-primary flex items-center justify-center"
                        title={`Atalho: Tecla ${shortcut}`}
                        aria-hidden="true"
                      >
                        {shortcut}
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditScene(scene)}
                        aria-label={`Editar cena ${scene.name}`}
                        className="taste-btn p-1.5 rounded-md bg-bg-base text-ink-secondary hover:text-ink-primary border border-border-default"
                        title="Editar cena"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Excluir cena',
                            message: `Deseja excluir a cena "${scene.name}"? As faixas e playlists associadas permanecem intactas.`,
                            confirmLabel: 'Excluir cena',
                            danger: true,
                          });
                          if (!ok) return;
                          try {
                            await onDeleteScene(scene);
                            toast(`Cena "${scene.name}" excluída.`, 'success');
                          } catch (err) {
                            toast(
                              err instanceof Error ? err.message : 'Erro ao excluir cena.',
                              'error'
                            );
                          }
                        }}
                        aria-label={`Excluir cena ${scene.name}`}
                        className="taste-btn p-1.5 rounded-md bg-bg-base text-accent-text hover:bg-accent/20 border border-border-default"
                        title="Excluir cena"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {roomState && roomState.queue.length > 0 && (
        <div className="rounded-xl border border-border-default bg-bg-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-ink-secondary">
              Fila da playlist atual ({roomState.queue.length} faixas)
            </h2>
            {activePlaylist && (
              <button
                type="button"
                onClick={() => onOpenPlaylistEditor(activePlaylist.id)}
                className="text-xs font-semibold text-accent-text hover:underline"
              >
                Editar ou reordenar playlist
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {roomState.queue.map((track, i) => {
              const isCurrent = roomState.currentTrack?.id === track.id;
              return (
                <button
                  key={`${track.id}-${i}`}
                  type="button"
                  onClick={() => onSelectTrack(track.id)}
                  className={`taste-card flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left ${
                    isCurrent
                      ? 'border-accent bg-accent/15 text-ink-primary shadow-brand-glow-sm'
                      : 'border-border-subtle bg-bg-base hover:border-border-strong text-ink-secondary'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono tabular-nums text-ink-muted w-6 shrink-0">
                      {i + 1}.
                    </span>
                    <span className="text-xs font-semibold truncate text-ink-primary">
                      {track.title}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-bg-elevated border border-border-default text-ink-secondary shrink-0">
                    {track.sourceType === 'youtube' ? 'YouTube' : 'MP3'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

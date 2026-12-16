import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  CloudRain,
  Disc3,
  ListMusic,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Playlist,
  RoomPlaybackState,
  RoomPulseEvent,
  SceneButton,
  Track,
} from '../types';
import { useFeedback } from './FeedbackContext';
import { SceneIcon, stripEmoji } from '../utils/icons';
import { EqualizerBars } from './EqualizerBars';
import { OnboardingGuideCard } from './OnboardingGuideCard';
import { getPulseMeta } from './AtmospherePulseBar';
import { uiSounds } from '../utils/uiSounds';

interface SceneGridViewProps {
  roomCode: string;
  scenes: SceneButton[];
  playlists: Playlist[];
  tracks: Track[];
  roomState: RoomPlaybackState | null;
  activePlaylist: Playlist | null;
  isCrossfading: boolean;
  recentPulses: RoomPulseEvent[];
  onCopyShareLink: () => void;
  onOpenCommandPalette: () => void;
  onOpenTelemetry: () => void;
  onCreateScene: () => void;
  onEditScene: (scene: SceneButton) => void;
  onDeleteScene: (scene: SceneButton) => Promise<void>;
  onTriggerScene: (sceneId: string) => void;
  onSelectTrack: (trackId: string) => void;
  onOpenPlaylistEditor: (playlistId: string) => void;
}

export const SceneGridView: React.FC<SceneGridViewProps> = ({
  roomCode,
  scenes,
  playlists,
  tracks,
  roomState,
  activePlaylist,
  isCrossfading,
  recentPulses,
  onCopyShareLink,
  onOpenCommandPalette,
  onOpenTelemetry,
  onCreateScene,
  onEditScene,
  onDeleteScene,
  onTriggerScene,
  onSelectTrack,
  onOpenPlaylistEditor,
}) => {
  const { confirm, toast } = useFeedback();
  const shouldReduceMotion = useReducedMotion();

  const handleCardPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--spot-x', `${Math.round(e.clientX - rect.left)}px`);
    e.currentTarget.style.setProperty('--spot-y', `${Math.round(e.clientY - rect.top)}px`);
  };

  return (
    <div className="space-y-8">
      {/* Guia amigavel de 3 passos (Mobbin — dispensavel) */}
      <OnboardingGuideCard
        roomCode={roomCode}
        onCopyShareLink={onCopyShareLink}
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenTelemetry={onOpenTelemetry}
      />

      {/* Cabecalho da secao de cenas */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-3xl xl:text-4xl uppercase tracking-wide text-ink-primary leading-none">
              Botões de Cena
            </h1>
            {/* Reacoes silenciosas dos ouvintes chegando ao vivo */}
            <div className="flex items-center gap-1.5 flex-wrap" aria-live="polite">
              <AnimatePresence mode="popLayout">
                {recentPulses.slice(-3).map((pulse) => {
                  const { label, Icon } = getPulseMeta(pulse.kind);
                  return (
                    <motion.span
                      key={pulse.id}
                      initial={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.92, y: 4 }
                      }
                      animate={
                        shouldReduceMotion
                          ? { opacity: 1 }
                          : { opacity: 1, scale: 1, y: 0 }
                      }
                      exit={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.94, y: -4 }
                      }
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="inline-flex items-center gap-1.5 rounded-sharp border border-border-strong bg-bg-surface-2 px-2.5 py-1 text-xs text-ink-primary"
                    >
                      <Icon className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>{label}</span>
                    </motion.span>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
          <p className="text-sm text-ink-muted">
            Clique em uma cena ou pressione 1 a 9 para alternar a atmosfera. Use Espaço para pausar ou Ctrl+K para buscar.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            uiSounds.tap();
            onCreateScene();
          }}
          className="btn-primary px-4 py-2.5 text-xs uppercase shrink-0"
        >
          <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          <span>Nova cena</span>
        </button>
      </div>

      {/* Grade de pads de cena (ativo em inversao branco/preto + spotlight ReactBits/Bencho) */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
        {scenes.map((scene) => {
          const isActive = roomState?.activeSceneId === scene.id;
          const isScenePlaying = isActive && Boolean(roomState?.isPlaying);
          const linkedPlaylist = playlists.find((p) => p.id === scene.playlistId);
          const linkedAmbient = tracks.find((t) => t.id === scene.ambientTrackId);
          const safeSceneName = stripEmoji(scene.name) || 'Cena';
          const safePlaylistName = stripEmoji(linkedPlaylist?.name);
          const safeAmbientTitle = stripEmoji(linkedAmbient?.title);

          return (
            <div
              key={scene.id}
              onMouseMove={!isActive ? handleCardPointerMove : undefined}
              className={`group relative rounded-sharp border ui-transition scene-pad-press ${
                isActive
                  ? 'bg-accent text-accent-ink border-accent'
                  : 'spotlight-card bg-bg-surface text-ink-primary border-border-default hover:bg-bg-surface-2 hover:border-border-strong'
              }`}
            >
              {/* Barra superior de utilidades: atalho numerico + acoes de edicao */}
              <div className="flex items-center justify-between px-4 pt-3.5 relative z-10">
                <span
                  className={`font-display text-sm tabular-nums ${
                    isActive ? 'text-accent-ink' : 'text-ink-dim'
                  }`}
                >
                  {scene.shortcutKey ? `0${scene.shortcutKey}` : '--'}
                </span>

                <div className="flex items-center gap-1">
                  {isActive && (
                    <span className="inline-flex items-center gap-1.5 mr-1 text-xs font-semibold text-accent-ink">
                      <EqualizerBars active={isScenePlaying} />
                      <span>{isScenePlaying ? 'No ar' : 'Ativa'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.tap();
                      onEditScene(scene);
                    }}
                    className={`ui-transition p-1.5 rounded-sharp ${
                      isActive
                        ? 'text-accent-ink/70 hover:text-accent-ink hover:bg-black/10'
                        : 'text-ink-muted hover:text-ink-primary hover:bg-bg-base opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                    title={`Editar cena ${safeSceneName}`}
                    aria-label={`Editar cena ${safeSceneName}`}
                  >
                    <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const accepted = await confirm({
                        title: 'Excluir cena',
                        message: `Deseja remover o botão de cena "${safeSceneName}"?`,
                        confirmLabel: 'Excluir',
                        danger: true,
                      });
                      if (!accepted) return;
                      try {
                        await onDeleteScene(scene);
                        toast(`Cena "${safeSceneName}" removida.`, 'info');
                      } catch (err) {
                        toast(
                          err instanceof Error ? err.message : 'Erro ao excluir cena.',
                          'error'
                        );
                      }
                    }}
                    className={`ui-transition p-1.5 rounded-sharp ${
                      isActive
                        ? 'text-accent-ink/70 hover:text-accent-ink hover:bg-black/10'
                        : 'text-ink-muted hover:text-ink-primary hover:bg-bg-base opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                    title={`Excluir cena ${safeSceneName}`}
                    aria-label={`Excluir cena ${safeSceneName}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Botao principal de disparo da cena */}
              <button
                type="button"
                onClick={() => {
                  uiSounds.sceneSwitch();
                  onTriggerScene(scene.id);
                }}
                aria-pressed={isActive}
                className="relative z-10 w-full text-left px-4 pt-4 pb-5 flex flex-col justify-between min-h-[124px]"
              >
                <div className="flex items-center gap-3 mb-4">
                  <span
                    className={`w-10 h-10 rounded-sharp border flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'border-accent-ink/25 bg-accent-ink/5 text-accent-ink'
                        : 'border-border-default bg-bg-base text-ink-primary'
                    }`}
                  >
                    <SceneIcon value={scene.emoji} className="w-5 h-5" strokeWidth={1.5} />
                  </span>

                  <span className="font-display text-2xl uppercase tracking-wide leading-tight truncate">
                    {safeSceneName}
                  </span>
                </div>

                <div
                  className={`space-y-1 text-xs ${
                    isActive ? 'text-accent-ink/80' : 'text-ink-muted'
                  }`}
                >
                  <p className="flex items-center gap-1.5 truncate">
                    <ListMusic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    <span className="truncate">
                      {safePlaylistName || 'Sem playlist vinculada'}
                    </span>
                  </p>
                  {linkedAmbient && (
                    <p className="flex items-center gap-1.5 truncate">
                      <CloudRain className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      <span className="truncate">
                        {safeAmbientTitle} ({Math.round(scene.ambientVolume * 100)}%)
                      </span>
                    </p>
                  )}
                </div>
              </button>
            </div>
          );
        })}

        {scenes.length === 0 && (
          <div className="col-span-full rounded-sharp border border-dashed border-border-default bg-bg-surface p-12 text-center space-y-3">
            <p className="font-display text-xl uppercase tracking-wide text-ink-primary">
              Nenhuma cena criada neste perfil
            </p>
            <p className="text-sm text-ink-muted max-w-md mx-auto">
              Crie botões de cena para disparar playlists e camadas ambiente com um clique ou tecla numérica.
            </p>
            <button
              type="button"
              onClick={onCreateScene}
              className="btn-primary px-4 py-2 text-xs uppercase mt-2"
            >
              <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Criar primeira cena</span>
            </button>
          </div>
        )}
      </div>

      {/* Fila da playlist em execucao separada por divisor pontilhado */}
      {activePlaylist && (
        <section className="divider-dotted pt-8 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Disc3
                className={`w-4 h-4 text-ink-primary shrink-0 ${
                  isCrossfading ? 'animate-spin' : ''
                }`}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <h2 className="font-display text-lg uppercase tracking-wide text-ink-primary truncate">
                Fila ativa: {stripEmoji(activePlaylist.name)}
              </h2>
              {isCrossfading && (
                <span className="rounded-sharp border border-border-strong px-2 py-0.5 text-xs text-ink-primary shrink-0">
                  Crossfade
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenPlaylistEditor(activePlaylist.id)}
              className="btn-outline px-3 py-1.5 text-xs uppercase shrink-0"
            >
              <span>Editar ordem</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-sharp border border-border-default bg-bg-surface divide-y divide-border-default">
            {activePlaylist.tracks.map((tr, i) => {
              const isCurrent = roomState?.currentTrack?.id === tr.id;
              const isTrackPlaying = isCurrent && Boolean(roomState?.isPlaying);
              const safeTitle = stripEmoji(tr.title) || 'Faixa sem título';

              return (
                <button
                  key={`${tr.id}-${i}`}
                  type="button"
                  onClick={() => {
                    uiSounds.tap();
                    onSelectTrack(tr.id);
                  }}
                  className={`ui-transition w-full px-4 py-3 flex items-center justify-between gap-4 text-left ${
                    isCurrent
                      ? 'bg-accent text-accent-ink'
                      : 'hover:bg-bg-surface-2 text-ink-primary'
                  }`}
                >
                  <span className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 flex items-center justify-center shrink-0">
                      {isCurrent ? (
                        <EqualizerBars active={isTrackPlaying} />
                      ) : (
                        <span className="text-xs tabular-nums text-ink-dim">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                      )}
                    </span>
                    <span className="text-sm font-medium truncate">
                      {safeTitle}
                    </span>
                  </span>

                  <span
                    className={`text-xs shrink-0 ${
                      isCurrent ? 'text-accent-ink/80' : 'text-ink-dim'
                    }`}
                  >
                    {tr.sourceType === 'youtube' ? 'YouTube' : 'MP3'}
                  </span>
                </button>
              );
            })}

            {activePlaylist.tracks.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-ink-muted">
                Esta playlist ainda não possui faixas. Adicione áudios pela aba Playlists ou Biblioteca.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

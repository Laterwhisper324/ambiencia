import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CornerDownLeft,
  Headphones,
  ListMusic,
  Music,
  Plus,
  Search,
  Share2,
  UserCog,
  X,
} from 'lucide-react';
import type { Playlist, SceneButton, Track } from '../types';
import { SceneIcon, stripEmoji } from '../utils/icons';
import { uiSounds } from '../utils/uiSounds';

interface CommandItem {
  id: string;
  group: 'Cenas' | 'Playlists' | 'Faixas' | 'Ações';
  title: string;
  subtitle?: string;
  iconKey?: string;
  kind: 'scene' | 'playlist' | 'track' | 'action';
  actionId?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  isHost: boolean;
  scenes: SceneButton[];
  playlists: Playlist[];
  tracks: Track[];
  onTriggerScene: (sceneId: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectTrack: (trackId: string) => void;
  onCopyShareLink: () => void;
  onOpenTelemetry: () => void;
  onCreateScene: () => void;
  onOpenProfiles: () => void;
  onToggleListenerView: () => void;
}

/**
 * Paleta de comandos instantanea (Ctrl+K).
 * Regra Emil Kowalski: atalho de teclado frequente abre e fecha SEM animacao (como Raycast).
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  isHost,
  scenes,
  playlists,
  tracks,
  onTriggerScene,
  onSelectPlaylist,
  onSelectTrack,
  onCopyShareLink,
  onOpenTelemetry,
  onCreateScene,
  onOpenProfiles,
  onToggleListenerView,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    if (isHost) {
      for (const sc of scenes) {
        const name = stripEmoji(sc.name) || 'Cena';
        list.push({
          id: `scene-${sc.id}`,
          group: 'Cenas',
          title: name,
          subtitle: sc.shortcutKey ? `Atalho tecla ${sc.shortcutKey}` : 'Disparar cena',
          iconKey: sc.emoji,
          kind: 'scene',
          onSelect: () => {
            uiSounds.sceneSwitch();
            onTriggerScene(sc.id);
            onClose();
          },
        });
      }

      for (const pl of playlists) {
        const name = stripEmoji(pl.name) || 'Playlist';
        list.push({
          id: `pl-${pl.id}`,
          group: 'Playlists',
          title: name,
          subtitle: `${pl.tracks.length} ${pl.tracks.length === 1 ? 'faixa' : 'faixas'}`,
          kind: 'playlist',
          onSelect: () => {
            uiSounds.tap();
            onSelectPlaylist(pl.id);
            onClose();
          },
        });
      }

      for (const tr of tracks.slice(0, 40)) {
        const title = stripEmoji(tr.title) || 'Faixa';
        list.push({
          id: `tr-${tr.id}`,
          group: 'Faixas',
          title,
          subtitle: tr.sourceType === 'youtube' ? 'YouTube' : 'Áudio direto',
          kind: 'track',
          onSelect: () => {
            uiSounds.tap();
            onSelectTrack(tr.id);
            onClose();
          },
        });
      }
    }

    list.push(
      {
        id: 'act-copy',
        group: 'Ações',
        title: 'Copiar link de convite da sala',
        subtitle: 'Compartilhar com ouvintes',
        kind: 'action',
        actionId: 'copy',
        onSelect: () => {
          uiSounds.success();
          onCopyShareLink();
          onClose();
        },
      },
      {
        id: 'act-telemetry',
        group: 'Ações',
        title: 'Abrir telemetria e latência da conexão',
        subtitle: 'Gráfico RTT, estabilidade e ressincronização',
        kind: 'action',
        actionId: 'telemetry',
        onSelect: () => {
          uiSounds.tap();
          onOpenTelemetry();
          onClose();
        },
      }
    );

    if (isHost) {
      list.push(
        {
          id: 'act-new-scene',
          group: 'Ações',
          title: 'Criar novo botão de cena',
          subtitle: 'Vincular playlist e som ambiente',
          kind: 'action',
          actionId: 'new-scene',
          onSelect: () => {
            uiSounds.tap();
            onCreateScene();
            onClose();
          },
        },
        {
          id: 'act-profiles',
          group: 'Ações',
          title: 'Trocar ou gerenciar perfis de mestre',
          subtitle: 'Playlists e cenas separadas por campanha',
          kind: 'action',
          actionId: 'profiles',
          onSelect: () => {
            uiSounds.tap();
            onOpenProfiles();
            onClose();
          },
        },
        {
          id: 'act-listener',
          group: 'Ações',
          title: 'Visualizar tela do ouvinte',
          subtitle: 'Ver exatamente o que os participantes acompanham',
          kind: 'action',
          actionId: 'listener',
          onSelect: () => {
            uiSounds.tap();
            onToggleListenerView();
            onClose();
          },
        }
      );
    }

    return list;
  }, [
    isHost,
    scenes,
    playlists,
    tracks,
    onTriggerScene,
    onSelectPlaylist,
    onSelectTrack,
    onCopyShareLink,
    onOpenTelemetry,
    onCreateScene,
    onOpenProfiles,
    onToggleListenerView,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          (it.subtitle && it.subtitle.toLowerCase().includes(q)) ||
          it.group.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  const renderIcon = (item: CommandItem) => {
    if (item.kind === 'scene') {
      return <SceneIcon value={item.iconKey} className="w-4 h-4" strokeWidth={1.5} />;
    }
    if (item.kind === 'playlist') {
      return <ListMusic className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
    }
    if (item.kind === 'track') {
      return <Music className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
    }
    switch (item.actionId) {
      case 'copy':
        return <Share2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
      case 'telemetry':
        return <Activity className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
      case 'new-scene':
        return <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
      case 'profiles':
        return <UserCog className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
      default:
        return <Headphones className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-start justify-center modal-scrim pt-24 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca rápida e comandos"
        className="w-full max-w-xl rounded-sharp border border-border-strong bg-bg-surface text-ink-primary overflow-hidden"
      >
        <div className="flex items-center gap-3 border-b border-border-default px-4 py-3.5">
          <Search className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Buscar cenas, playlists, faixas ou ações"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cena, playlist, faixa ou ação…"
            className="flex-1 bg-transparent text-sm text-ink-primary placeholder-ink-dim focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca rápida"
            className="p-1 text-ink-muted hover:text-ink-primary"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-border-default">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-ink-muted">
              Nenhum resultado para “{query}”.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left ${
                    selected
                      ? 'bg-accent text-accent-ink'
                      : 'bg-bg-surface text-ink-primary hover:bg-bg-surface-2'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0">{renderIcon(item)}</span>
                    <span className="min-w-0 block">
                      <span className="block text-sm font-medium truncate">
                        {item.title}
                      </span>
                      {item.subtitle && (
                        <span
                          className={`block text-xs truncate ${
                            selected ? 'text-accent-ink/75' : 'text-ink-dim'
                          }`}
                        >
                          {item.subtitle}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className={`text-xs shrink-0 ${
                      selected ? 'text-accent-ink/80' : 'text-ink-dim'
                    }`}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="border-t border-border-default bg-bg-base px-4 py-2 flex items-center justify-between text-xs text-ink-dim">
          <span>Use as setas para navegar</span>
          <span className="inline-flex items-center gap-1.5">
            <CornerDownLeft className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
            <span>Enter para executar · Esc para fechar</span>
          </span>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, Pencil, Trash2, Check, UserCog, AlertCircle } from 'lucide-react';
import type { MasterProfile } from '../types';
import { api } from '../services/api';
import { useFeedback } from './FeedbackContext';
import {
  PROFILE_ICON_PRESETS,
  ProfileIcon,
  containsEmoji,
  normalizeProfileIconKey,
  stripEmoji,
  stripEmojiInput,
} from '../utils/icons';

interface ProfileManagerModalProps {
  open: boolean;
  profiles: MasterProfile[];
  activeProfileId: string;
  onSelectProfile: (profileId: string) => void;
  onProfilesChanged: () => Promise<MasterProfile[]>;
  onClose: () => void;
}

export const ProfileManagerModal: React.FC<ProfileManagerModalProps> = ({
  open,
  profiles,
  activeProfileId,
  onSelectProfile,
  onProfilesChanged,
  onClose,
}) => {
  const { toast, confirm } = useFeedback();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('crown');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emojiStrippedHint, setEmojiStrippedHint] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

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

  const startCreate = () => {
    setIsCreating(true);
    setEditingId(null);
    setName('');
    setAvatar('crown');
    setDescription('');
    setError(null);
    setEmojiStrippedHint(false);
  };

  const startEdit = (profile: MasterProfile) => {
    setIsCreating(false);
    setEditingId(profile.id);
    setName(stripEmoji(profile.name));
    setAvatar(normalizeProfileIconKey(profile.avatar));
    setDescription(stripEmoji(profile.description || ''));
    setError(null);
    setEmojiStrippedHint(false);
  };

  const cancelForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setError(null);
    setEmojiStrippedHint(false);
  };

  const handleSafeInput = (raw: string, setter: (v: string) => void) => {
    if (containsEmoji(raw)) {
      setEmojiStrippedHint(true);
      setter(stripEmojiInput(raw));
    } else {
      setter(raw);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = stripEmoji(name);
    const cleanedDesc = stripEmoji(description);
    if (!cleanedName) {
      setError('Digite o nome do mestre ou da campanha.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await api.updateProfile(editingId, {
          name: cleanedName,
          avatar: avatar || 'user',
          color: '#ffffff',
          description: cleanedDesc,
        });
        await onProfilesChanged();
        toast(`Perfil "${cleanedName}" atualizado.`, 'success');
      } else {
        const { profile } = await api.createProfile({
          name: cleanedName,
          avatar: avatar || 'user',
          color: '#ffffff',
          description: cleanedDesc,
        });
        await onProfilesChanged();
        onSelectProfile(profile.id);
        toast(`Perfil "${cleanedName}" criado.`, 'success');
      }
      cancelForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar perfil de mestre.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (profile: MasterProfile) => {
    if (profiles.length <= 1) return;
    const safeName = stripEmoji(profile.name) || 'este perfil';
    const accepted = await confirm({
      title: 'Excluir perfil de mestre',
      message: `Tem certeza que deseja excluir o perfil "${safeName}"? Todas as playlists (${profile.playlistCount}) e cenas (${profile.sceneCount}) exclusivas deste perfil serão removidas. As faixas da Biblioteca permanecerão intactas.`,
      confirmLabel: 'Excluir perfil',
      danger: true,
    });
    if (!accepted) return;

    setSaving(true);
    setError(null);
    try {
      const res = await api.deleteProfile(profile.id);
      const updated = await onProfilesChanged();
      if (profile.id === activeProfileId) {
        const fallback = updated[0]?.id || res.profiles[0]?.id;
        if (fallback) onSelectProfile(fallback);
      }
      if (editingId === profile.id) {
        cancelForm();
      }
      toast(`Perfil "${safeName}" removido.`, 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir perfil.');
    } finally {
      setSaving(false);
    }
  };

  const showForm = isCreating || Boolean(editingId);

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
        aria-labelledby="profile-modal-title"
        className="w-full max-w-2xl rounded-sharp border border-border-strong bg-bg-surface text-ink-primary overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border-default px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center text-ink-primary">
              <UserCog className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <h2
                id="profile-modal-title"
                className="font-display text-xl uppercase tracking-wide text-ink-primary"
              >
                Perfis de Mestre
              </h2>
              <p className="text-xs text-ink-muted">
                Cada mestre possui suas próprias playlists e cenas, compartilhando a mesma Biblioteca.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerenciador de perfis"
            className="ui-transition rounded-sharp p-1.5 text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="rounded-sharp border border-dashed border-border-strong bg-bg-base px-4 py-2.5 text-xs text-ink-primary flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {!showForm ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-ink-muted">
                  Perfis disponíveis ({profiles.length})
                </span>
                <button
                  type="button"
                  onClick={startCreate}
                  className="btn-primary px-3.5 py-2 text-xs uppercase"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Novo perfil
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {profiles.map((prof) => {
                  const isActive = prof.id === activeProfileId;
                  const safeName = stripEmoji(prof.name) || 'Mestre';
                  const safeDesc = stripEmoji(prof.description);
                  return (
                    <div
                      key={prof.id}
                      className={`rounded-sharp border p-4 flex flex-col justify-between gap-3 ui-transition ${
                        isActive
                          ? 'border-border-strong bg-bg-surface-2'
                          : 'border-border-default bg-bg-base hover:border-border-strong'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProfile(prof.id);
                          onClose();
                        }}
                        className="flex items-start gap-3 text-left w-full"
                      >
                        <span
                          className={`w-10 h-10 rounded-sharp flex items-center justify-center shrink-0 border ${
                            isActive
                              ? 'bg-accent text-accent-ink border-accent'
                              : 'bg-bg-surface text-ink-primary border-border-default'
                          }`}
                        >
                          <ProfileIcon value={prof.avatar} className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1 block">
                          <span className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-ink-primary truncate">
                              {safeName}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 rounded-sharp border border-border-strong bg-accent text-accent-ink px-1.5 py-0.5 text-xs font-semibold">
                                <Check className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                Ativo
                              </span>
                            )}
                          </span>
                          {safeDesc && (
                            <span className="block text-xs text-ink-muted line-clamp-2 mt-1">
                              {safeDesc}
                            </span>
                          )}
                          <span className="block text-xs tabular-nums text-ink-dim mt-2">
                            {prof.playlistCount}{' '}
                            {prof.playlistCount === 1 ? 'playlist' : 'playlists'} ·{' '}
                            {prof.sceneCount} {prof.sceneCount === 1 ? 'cena' : 'cenas'}
                          </span>
                        </span>
                      </button>

                      <div className="divider-dotted pt-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProfile(prof.id);
                            onClose();
                          }}
                          className={
                            isActive
                              ? 'text-xs font-medium text-ink-dim cursor-default'
                              : 'btn-link text-xs'
                          }
                        >
                          {isActive ? 'Selecionado' : 'Usar perfil'}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(prof)}
                            className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-surface"
                            aria-label={`Editar perfil ${safeName}`}
                            title="Editar perfil"
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          {profiles.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDelete(prof)}
                              disabled={saving}
                              className="ui-transition p-1.5 rounded-sharp text-ink-muted hover:text-ink-primary hover:bg-bg-surface disabled:opacity-40"
                              aria-label={`Excluir perfil ${safeName}`}
                              title="Excluir perfil"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base uppercase tracking-wide text-ink-primary">
                  {editingId ? 'Editar perfil de mestre' : 'Criar novo perfil de mestre'}
                </h3>
                <button
                  type="button"
                  onClick={cancelForm}
                  className="btn-link text-xs"
                >
                  Voltar para a lista
                </button>
              </div>

              <div>
                <label
                  htmlFor="profile-name-input"
                  className="block text-xs font-medium text-ink-muted mb-1.5"
                >
                  Nome do mestre ou campanha
                </label>
                <input
                  id="profile-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => handleSafeInput(e.target.value, setName)}
                  placeholder="Ex.: Mestre Lucas, Campanha Curse of Strahd"
                  maxLength={60}
                  autoFocus
                  className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-desc-input"
                  className="block text-xs font-medium text-ink-muted mb-1.5"
                >
                  Descrição (opcional)
                </label>
                <input
                  id="profile-desc-input"
                  type="text"
                  value={description}
                  onChange={(e) => handleSafeInput(e.target.value, setDescription)}
                  placeholder="Ex.: Mesa de sexta-feira, D&D 5e"
                  maxLength={200}
                  className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                />
                {emojiStrippedHint && (
                  <p className="mt-1.5 text-xs text-ink-dim">
                    Emojis não são suportados no texto e foram removidos.
                  </p>
                )}
              </div>

              <div>
                <span className="block text-xs font-medium text-ink-muted mb-2">
                  Ícone do perfil
                </span>
                <div className="grid grid-cols-6 gap-1.5">
                  {PROFILE_ICON_PRESETS.map(({ key, label, Icon }) => {
                    const selected = avatar === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAvatar(key)}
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

              <div className="divider-dotted pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={cancelForm}
                  className="btn-outline px-4 py-2 text-xs uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-5 py-2 text-xs uppercase"
                >
                  {saving ? 'Salvando...' : editingId ? 'Salvar perfil' : 'Criar e ativar perfil'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

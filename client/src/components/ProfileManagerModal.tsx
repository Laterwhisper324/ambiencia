import React, { useState, useEffect, useId } from 'react';
import { X, Plus, Edit3, Trash2, Check, UserCog, ListMusic, Sparkles } from 'lucide-react';
import type { MasterProfile } from '../types';
import { api } from '../services/api';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';
import { useFeedback } from './FeedbackContext';

interface Props {
  open: boolean;
  profiles: MasterProfile[];
  activeProfileId: string;
  onSelectProfile: (profileId: string) => void;
  onProfilesChanged: () => Promise<MasterProfile[]>;
  onClose: () => void;
}

const AVATAR_PRESETS = [
  '👑', '🐉', '🧙', '⚔️', '🎲', '🦇', '🕯️', '🦊',
  '💀', '🌙', '🛡️', '🎭', '🔮', '🦉', '🔥', '🧭',
];

const COLOR_PRESETS = [
  '#cc001e',
  '#f59e0b',
  '#10b981',
  '#2563eb',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#64748b',
];

export const ProfileManagerModal: React.FC<Props> = ({
  open,
  profiles,
  activeProfileId,
  onSelectProfile,
  onProfilesChanged,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useDialogAccessibility(open, onClose);
  const { confirm, toast } = useFeedback();

  const [formMode, setFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('🧙');
  const [color, setColor] = useState('#cc001e');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setFormMode('none');
      setEditingId(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const openCreateForm = () => {
    setFormMode('create');
    setEditingId(null);
    setName('');
    setAvatar('🧙');
    setColor('#cc001e');
    setDescription('');
    setError(null);
  };

  const openEditForm = (profile: MasterProfile) => {
    setFormMode('edit');
    setEditingId(profile.id);
    setName(profile.name);
    setAvatar(profile.avatar || '🎭');
    setColor(profile.color || '#cc001e');
    setDescription(profile.description || '');
    setError(null);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome do mestre ou da campanha.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (formMode === 'create') {
        const { profile } = await api.createProfile({
          name: name.trim(),
          avatar,
          color,
          description: description.trim(),
        });
        await onProfilesChanged();
        onSelectProfile(profile.id);
        setFormMode('none');
      } else if (formMode === 'edit' && editingId) {
        await api.updateProfile(editingId, {
          name: name.trim(),
          avatar,
          color,
          description: description.trim(),
        });
        await onProfilesChanged();
        setFormMode('none');
        setEditingId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async (profile: MasterProfile) => {
    if (profiles.length <= 1) return;
    const confirmed = await confirm({
      title: `Excluir perfil "${profile.name}"`,
      message:
        'As playlists e cenas deste perfil serão removidas, mas todas as faixas da Biblioteca compartilhada continuam salvas.',
      confirmLabel: 'Excluir perfil',
      danger: true,
    });
    if (!confirmed) return;

    setError(null);
    try {
      const res = await api.deleteProfile(profile.id);
      const updated = await onProfilesChanged();
      if (activeProfileId === profile.id) {
        const nextId = res.profiles[0]?.id || updated[0]?.id;
        if (nextId) onSelectProfile(nextId);
      }
      toast(`Perfil "${profile.name}" excluído.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir perfil.';
      setError(msg);
      toast(msg, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-2xl rounded-xl border border-border-default bg-bg-surface shadow-card-elevated overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4 bg-bg-inset">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent-text">
              <UserCog className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-display text-base font-bold text-ink-primary tracking-tight"
              >
                Perfis de Mestre
              </h2>
              <p className="text-xs text-ink-secondary">
                Cada mestre possui suas próprias playlists e cenas. A biblioteca de áudios é compartilhada.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerenciador de perfis"
            className="taste-btn rounded-md p-2 text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs text-ink-primary"
            >
              {error}
            </div>
          )}

          {/* Create / Edit Profile Form */}
          {formMode !== 'none' ? (
            <form
              onSubmit={handleSaveForm}
              className="rounded-lg border border-border-default bg-bg-base p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h3 className="text-sm font-bold text-ink-primary">
                  {formMode === 'create' ? 'Novo perfil de mestre' : 'Editar perfil de mestre'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormMode('none')}
                  className="text-xs text-ink-secondary hover:text-ink-primary"
                >
                  Voltar à lista
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="profile-name-input"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Nome do mestre ou campanha
                  </label>
                  <input
                    id="profile-name-input"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Mestre Lucas — Ordem Paranormal"
                    className="w-full rounded-lg border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-ink-primary placeholder-ink-muted focus:border-accent"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-desc-input"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Descrição (opcional)
                  </label>
                  <input
                    id="profile-desc-input"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex.: Mesa de sábado, terror investigativo"
                    className="w-full rounded-lg border border-border-default bg-bg-surface px-3.5 py-2 text-sm text-ink-primary placeholder-ink-muted focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Ícone do perfil
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_PRESETS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setAvatar(em)}
                      aria-pressed={avatar === em}
                      aria-label={`Selecionar avatar ${em}`}
                      className={`taste-btn w-9 h-9 rounded-md flex items-center justify-center text-base border ${
                        avatar === em
                          ? 'bg-accent/20 border-accent'
                          : 'bg-bg-surface border-border-default hover:border-border-strong'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Cor do perfil
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-pressed={color.toLowerCase() === c.toLowerCase()}
                      aria-label={`Selecionar cor ${c}`}
                      className={`w-7 h-7 rounded-full border-2 transition-transform duration-150 ${
                        color.toLowerCase() === c.toLowerCase()
                          ? 'border-white scale-110 shadow-md'
                          : 'border-white/20 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Escolher cor personalizada do perfil"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-border-default bg-bg-surface p-0.5"
                    title="Cor personalizada"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setFormMode('none')}
                  className="taste-btn rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="taste-btn inline-flex items-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover px-5 py-2 text-xs font-bold text-white shadow-brand-glow-sm disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Salvando...' : formMode === 'create' ? 'Criar e ativar' : 'Salvar'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-secondary">
                  Perfis cadastrados ({profiles.length})
                </span>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="taste-btn inline-flex items-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover px-4 py-2 text-xs font-bold text-white shadow-brand-glow-sm"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Novo perfil de mestre
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {profiles.map((profile) => {
                  const isActive = profile.id === activeProfileId;
                  return (
                    <div
                      key={profile.id}
                      className={`taste-card relative rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                        isActive
                          ? 'border-accent bg-accent/10 shadow-brand-glow-sm'
                          : 'border-border-subtle bg-bg-base hover:border-border-strong hover:bg-bg-elevated'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProfile(profile.id);
                            onClose();
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-md"
                        >
                          <span
                            className="w-11 h-11 rounded-lg flex items-center justify-center text-2xl shrink-0 border"
                            style={{
                              backgroundColor: `${profile.color || '#cc001e'}18`,
                              borderColor: `${profile.color || '#cc001e'}55`,
                            }}
                            aria-hidden="true"
                          >
                            {profile.avatar}
                          </span>
                          <span className="min-w-0 block">
                            <span className="flex items-center gap-2">
                              <span className="text-sm font-bold text-ink-primary truncate">
                                {profile.name}
                              </span>
                              {isActive && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent text-white shrink-0">
                                  Ativo
                                </span>
                              )}
                            </span>
                            <span className="block text-xs text-ink-secondary line-clamp-1 mt-0.5">
                              {profile.description || 'Playlists e cenas independentes'}
                            </span>
                          </span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditForm(profile)}
                            aria-label={`Editar perfil ${profile.name}`}
                            className="taste-btn p-1.5 rounded-md bg-bg-surface border border-border-default text-ink-secondary hover:text-ink-primary"
                            title="Editar perfil"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProfile(profile)}
                            disabled={profiles.length <= 1}
                            aria-label={`Excluir perfil ${profile.name}`}
                            className="taste-btn p-1.5 rounded-md bg-bg-surface border border-border-default text-accent-text hover:bg-accent/20 disabled:opacity-30 disabled:cursor-not-allowed"
                            title={
                              profiles.length <= 1
                                ? 'É necessário manter ao menos um perfil'
                                : 'Excluir perfil'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border-subtle text-xs font-mono tabular-nums text-ink-secondary">
                        <span className="inline-flex items-center gap-1.5">
                          <ListMusic className="w-3.5 h-3.5 text-accent-text" aria-hidden="true" />
                          {profile.playlistCount ?? 0}{' '}
                          {(profile.playlistCount ?? 0) === 1 ? 'playlist' : 'playlists'}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-status-warn" aria-hidden="true" />
                          {profile.sceneCount ?? 0}{' '}
                          {(profile.sceneCount ?? 0) === 1 ? 'cena' : 'cenas'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

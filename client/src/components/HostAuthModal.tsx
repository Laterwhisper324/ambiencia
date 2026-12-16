import React, { useEffect, useRef, useState } from 'react';
import { Lock, Plus, X, AlertCircle, ArrowUpRight } from 'lucide-react';
import type { MasterProfile } from '../types';
import {
  PROFILE_ICON_PRESETS,
  ProfileIcon,
  containsEmoji,
  stripEmoji,
  stripEmojiInput,
} from '../utils/icons';

interface HostAuthModalProps {
  open: boolean;
  step: 'password' | 'profile';
  passwordInput: string;
  authError: string | null;
  profiles: MasterProfile[];
  activeProfileId: string;
  quickProfileName: string;
  quickProfileAvatar: string;
  creatingQuickProfile: boolean;
  onPasswordChange: (val: string) => void;
  onSubmitPassword: (e: React.FormEvent) => void;
  onSelectProfile: (profileId: string) => void;
  onQuickProfileNameChange: (val: string) => void;
  onQuickProfileAvatarChange: (val: string) => void;
  onSubmitQuickProfile: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const HostAuthModal: React.FC<HostAuthModalProps> = ({
  open,
  step,
  passwordInput,
  authError,
  profiles,
  activeProfileId,
  quickProfileName,
  quickProfileAvatar,
  creatingQuickProfile,
  onPasswordChange,
  onSubmitPassword,
  onSelectProfile,
  onQuickProfileNameChange,
  onQuickProfileAvatarChange,
  onSubmitQuickProfile,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [emojiStrippedHint, setEmojiStrippedHint] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmojiStrippedHint(false);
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

  const handleQuickNameChange = (raw: string) => {
    if (containsEmoji(raw)) {
      setEmojiStrippedHint(true);
      onQuickProfileNameChange(stripEmojiInput(raw));
    } else {
      onQuickProfileNameChange(raw);
    }
  };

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
        aria-labelledby="host-auth-title"
        className={`w-full rounded-sharp border border-border-strong bg-bg-surface p-6 text-ink-primary space-y-5 ${
          step === 'profile' ? 'max-w-lg' : 'max-w-md'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center text-ink-primary shrink-0">
              <Lock className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <h2
                id="host-auth-title"
                className="font-display text-xl uppercase tracking-wide text-ink-primary"
              >
                {step === 'password'
                  ? 'Acesso do Mestre'
                  : 'Escolha seu perfil'}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {step === 'password'
                  ? 'Informe a senha universal de mestre para liberar o controle da sala.'
                  : 'Cada mestre possui playlists e cenas separadas na mesma biblioteca.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de autenticação"
            className="ui-transition rounded-sharp p-1.5 text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
          >
            <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-sharp border border-dashed border-border-strong bg-bg-base px-3.5 py-2.5 text-xs text-ink-primary flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{authError}</span>
          </div>
        )}

        {step === 'password' ? (
          <form onSubmit={onSubmitPassword} className="space-y-4">
            <div>
              <label
                htmlFor="host-password-input"
                className="block text-xs font-medium text-ink-muted mb-2"
              >
                Senha universal
              </label>
              <input
                id="host-password-input"
                type="password"
                value={passwordInput}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="Digite a senha do mestre"
                className="w-full rounded-sharp border border-border-default bg-bg-base px-3.5 py-2.5 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                autoFocus
              />
            </div>

            <div className="divider-dotted pt-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="btn-outline px-4 py-2 text-xs uppercase"
              >
                Continuar ouvindo
              </button>
              <button
                type="submit"
                className="btn-primary px-5 py-2 text-xs uppercase"
              >
                <span>Entrar como mestre</span>
                <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {profiles.map((prof) => {
                const isLastUsed = prof.id === activeProfileId;
                const safeName = stripEmoji(prof.name) || 'Mestre';
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onSelectProfile(prof.id)}
                    className={`ui-transition text-left rounded-sharp border p-3 flex items-center gap-3 ${
                      isLastUsed
                        ? 'border-border-strong bg-bg-surface-2'
                        : 'border-border-default bg-bg-base hover:border-border-strong hover:bg-bg-surface-2'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-sharp flex items-center justify-center shrink-0 border ${
                        isLastUsed
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-bg-surface text-ink-primary border-border-default'
                      }`}
                    >
                      <ProfileIcon value={prof.avatar} className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1 block">
                      <span className="block text-sm font-semibold text-ink-primary truncate">
                        {safeName}
                      </span>
                      <span className="block text-xs tabular-nums text-ink-dim">
                        {prof.playlistCount} pl · {prof.sceneCount} cenas
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={onSubmitQuickProfile}
              className="divider-dotted pt-4 space-y-3"
            >
              <label
                htmlFor="quick-profile-name-input"
                className="block text-xs font-medium text-ink-muted"
              >
                Ou crie um perfil rápido agora
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {PROFILE_ICON_PRESETS.slice(0, 8).map(({ key, label, Icon }) => {
                  const selected = quickProfileAvatar === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onQuickProfileAvatarChange(key)}
                      aria-label={`Ícone ${label}`}
                      aria-pressed={selected}
                      title={label}
                      className={`ui-transition w-8 h-8 rounded-sharp flex items-center justify-center border ${
                        selected
                          ? 'bg-accent text-accent-ink border-accent'
                          : 'bg-bg-base text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  id="quick-profile-name-input"
                  type="text"
                  value={quickProfileName}
                  onChange={(e) => handleQuickNameChange(e.target.value)}
                  placeholder="Nome do mestre ou campanha"
                  maxLength={60}
                  className="flex-1 rounded-sharp border border-border-default bg-bg-base px-3 py-2 text-sm text-ink-primary placeholder-ink-dim focus:border-border-strong"
                />
                <button
                  type="submit"
                  disabled={creatingQuickProfile || !quickProfileName.trim()}
                  className="btn-primary px-4 py-2 text-xs uppercase"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {creatingQuickProfile ? 'Criando...' : 'Criar'}
                </button>
              </div>
              {emojiStrippedHint && (
                <p className="text-xs text-ink-dim">
                  Emojis não são suportados no nome e foram removidos.
                </p>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

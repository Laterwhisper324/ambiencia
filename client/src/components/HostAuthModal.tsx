import React, { useId } from 'react';
import { Lock, UserCog, X } from 'lucide-react';
import type { MasterProfile } from '../types';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';

interface Props {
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

export const HostAuthModal: React.FC<Props> = ({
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
  const titleId = useId();
  const dialogRef = useDialogAccessibility(open, onClose);

  if (!open) return null;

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
        className="w-full max-w-md rounded-xl border border-border-default bg-bg-surface p-6 space-y-4 shadow-card-elevated"
      >
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <h2
            id={titleId}
            className="font-display text-base font-bold text-ink-primary flex items-center gap-2"
          >
            {step === 'password' ? (
              <>
                <Lock className="w-4 h-4 text-accent-text" aria-hidden="true" />
                Autenticação do Mestre
              </>
            ) : (
              <>
                <UserCog className="w-4 h-4 text-accent-text" aria-hidden="true" />
                Selecione seu Perfil de Mestre
              </>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de autenticação"
            className="taste-btn p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs text-ink-primary"
          >
            {authError}
          </div>
        )}

        {step === 'password' ? (
          <>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Informe a senha universal de mestre para liberar o painel de controle e escolher o seu perfil de playlists.
            </p>

            <form onSubmit={onSubmitPassword} className="space-y-4">
              <input
                type="password"
                aria-label="Senha universal de mestre"
                value={passwordInput}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="Senha universal de mestre"
                className="w-full rounded-lg border border-border-default bg-bg-base px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:border-accent"
                autoFocus
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="taste-btn rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="taste-btn rounded-lg bg-accent hover:bg-accent-hover px-5 py-2 text-xs font-bold text-white shadow-brand-glow-sm"
                >
                  Continuar
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary leading-relaxed">
              Senha confirmada! Escolha qual perfil de mestre você vai usar nesta sessão (cada perfil mantém suas playlists e cenas separadas):
            </p>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {profiles.map((profile) => {
                const isLastUsed = profile.id === activeProfileId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onSelectProfile(profile.id)}
                    className={`taste-card w-full text-left rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      isLastUsed
                        ? 'border-accent bg-accent/15'
                        : 'border-border-subtle bg-bg-base hover:border-accent/60 hover:bg-bg-elevated'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-md flex items-center justify-center text-lg border shrink-0"
                        style={{
                          backgroundColor: `${profile.color || '#cc001e'}18`,
                          borderColor: `${profile.color || '#cc001e'}55`,
                        }}
                        aria-hidden="true"
                      >
                        {profile.avatar}
                      </span>
                      <span className="min-w-0 block">
                        <span className="block text-xs font-bold text-ink-primary truncate">
                          {profile.name}
                        </span>
                        <span className="block text-[11px] font-mono tabular-nums text-ink-secondary">
                          {profile.playlistCount ?? 0} playlists · {profile.sceneCount ?? 0} cenas
                        </span>
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-accent-text shrink-0">Entrar</span>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={onSubmitQuickProfile}
              className="pt-3 border-t border-border-subtle space-y-2.5"
            >
              <span className="block text-xs font-semibold text-ink-secondary">
                Ou criar novo perfil de mestre:
              </span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Ícone do novo perfil"
                  value={quickProfileAvatar}
                  onChange={(e) => onQuickProfileAvatarChange(e.target.value)}
                  className="rounded-lg border border-border-default bg-bg-base px-2 py-2 text-base focus:border-accent"
                  title="Ícone do perfil"
                >
                  {['🧙', '👑', '🐉', '⚔️', '🎲', '🦇', '🕯️', '🔮'].map((em) => (
                    <option key={em} value={em}>
                      {em}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Nome do novo perfil de mestre"
                  value={quickProfileName}
                  onChange={(e) => onQuickProfileNameChange(e.target.value)}
                  placeholder="Nome do novo mestre..."
                  className="flex-1 rounded-lg border border-border-default bg-bg-base px-3 py-2 text-xs text-ink-primary placeholder-ink-muted focus:border-accent"
                />
                <button
                  type="submit"
                  disabled={!quickProfileName.trim() || creatingQuickProfile}
                  className="taste-btn rounded-lg bg-accent hover:bg-accent-hover px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  {creatingQuickProfile ? '...' : 'Criar'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

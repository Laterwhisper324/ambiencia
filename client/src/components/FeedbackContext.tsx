import React, { createContext, useCallback, useContext, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface FeedbackContextValue {
  toast: (message: string, variant?: ToastVariant) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const confirmTitleId = useId();
  const confirmDescId = useId();

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const resolveConfirm = useCallback((accepted: boolean) => {
    setConfirmState(null);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(accepted);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setConfirmState(options);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const confirmDialogRef = useDialogAccessibility(Boolean(confirmState), () =>
    resolveConfirm(false)
  );

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Accessible Toast Stack */}
      <div
        className="fixed top-20 right-6 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((item) => {
          const styles =
            item.variant === 'success'
              ? 'border-status-ok/40 bg-bg-surface text-emerald-200'
              : item.variant === 'error'
              ? 'border-accent/50 bg-bg-surface text-ink-primary'
              : item.variant === 'warning'
              ? 'border-status-warn/45 bg-bg-surface text-amber-200'
              : 'border-border-strong bg-bg-surface text-ink-primary';

          const Icon =
            item.variant === 'success'
              ? CheckCircle2
              : item.variant === 'error'
              ? AlertCircle
              : item.variant === 'warning'
              ? AlertTriangle
              : Info;

          const iconColor =
            item.variant === 'success'
              ? 'text-status-ok'
              : item.variant === 'error'
              ? 'text-accent-text'
              : item.variant === 'warning'
              ? 'text-status-warn'
              : 'text-status-info';

          return (
            <div
              key={item.id}
              role={item.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-card-elevated ${styles}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
                <span className="leading-relaxed break-words">{item.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Fechar notificação"
                className="taste-btn p-0.5 rounded text-ink-secondary hover:text-ink-primary shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Accessible Confirmation Dialog (replaces window.confirm) */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) resolveConfirm(false);
          }}
        >
          <div
            ref={confirmDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={confirmTitleId}
            aria-describedby={confirmDescId}
            tabIndex={-1}
            className="w-full max-w-md rounded-xl border border-border-default bg-bg-surface p-6 space-y-4 shadow-card-elevated"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  confirmState.danger
                    ? 'bg-accent/15 border-accent/35 text-accent-text'
                    : 'bg-status-warn/15 border-status-warn/35 text-status-warn'
                }`}
              >
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <h2
                  id={confirmTitleId}
                  className="font-display text-base font-bold text-ink-primary"
                >
                  {confirmState.title}
                </h2>
                <p
                  id={confirmDescId}
                  className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line"
                >
                  {confirmState.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="taste-btn rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary hover:bg-bg-hover"
              >
                {confirmState.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`taste-btn rounded-lg px-5 py-2 text-xs font-bold text-white shadow-brand-glow-sm ${
                  confirmState.danger
                    ? 'bg-accent hover:bg-accent-hover'
                    : 'bg-accent hover:bg-accent-hover'
                }`}
              >
                {confirmState.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within a FeedbackProvider');
  }
  return ctx;
}

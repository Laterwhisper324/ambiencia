import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { stripEmoji } from '../utils/icons';

export type ToastVariant = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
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
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);
  const nextIdRef = useRef(1);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const toast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = nextIdRef.current++;
    const safeMessage = stripEmoji(message) || message;
    setToasts((prev) => [...prev.slice(-3), { id, message: safeMessage, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const closeConfirm = useCallback(
    (result: boolean) => {
      setConfirmState((current) => {
        if (current) {
          current.resolve(result);
        }
        return null;
      });
    },
    []
  );

  useEffect(() => {
    if (!confirmState) return;
    const focusTimer = window.setTimeout(() => {
      (confirmState.options.danger ? cancelBtnRef.current : confirmBtnRef.current)?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmState, closeConfirm]);

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Toast stack (monochrome, status differentiated by icon + border style) */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed top-16 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role={item.variant === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-sharp px-3.5 py-2.5 text-xs bg-bg-surface text-ink-primary border ${
              item.variant === 'error'
                ? 'border-dashed border-border-strong'
                : item.variant === 'success'
                ? 'border-border-strong'
                : 'border-border-default'
            }`}
          >
            {item.variant === 'error' ? (
              <AlertCircle
                className="w-4 h-4 shrink-0 text-ink-primary mt-0.5"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : item.variant === 'success' ? (
              <CheckCircle2
                className="w-4 h-4 shrink-0 text-ink-primary mt-0.5"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <Info
                className="w-4 h-4 shrink-0 text-ink-muted mt-0.5"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            <span className="flex-1 leading-relaxed">{item.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== item.id))}
              aria-label="Fechar notificação"
              className="ui-transition p-0.5 text-ink-muted hover:text-ink-primary"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      {/* Accessible Confirmation Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center modal-scrim p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeConfirm(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            className="w-full max-w-md rounded-sharp border border-border-strong bg-bg-surface p-6 space-y-4"
          >
            <h2
              id="confirm-dialog-title"
              className="font-display text-lg uppercase tracking-wide text-ink-primary"
            >
              {stripEmoji(confirmState.options.title)}
            </h2>
            <p
              id="confirm-dialog-desc"
              className="text-sm text-ink-muted leading-relaxed"
            >
              {stripEmoji(confirmState.options.message)}
            </p>
            <div className="divider-dotted pt-4 flex items-center justify-end gap-2.5">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={() => closeConfirm(false)}
                className="btn-outline px-4 py-2 text-xs uppercase"
              >
                {confirmState.options.cancelLabel || 'Cancelar'}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                onClick={() => closeConfirm(true)}
                className="btn-primary px-4 py-2 text-xs uppercase"
              >
                {confirmState.options.confirmLabel || 'Confirmar'}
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
    throw new Error('useFeedback deve ser usado dentro de FeedbackProvider');
  }
  return ctx;
}

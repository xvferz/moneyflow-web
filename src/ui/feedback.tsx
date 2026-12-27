import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  message: string;
  title?: string;
  variant: ToastVariant;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface FeedbackContextValue {
  toast: (message: string, options?: { title?: string; variant?: ToastVariant }) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback harus dipakai di dalam FeedbackProvider.');
  return ctx;
}

const TOAST_ICONS: Record<ToastVariant, typeof Info> = {
  success: CircleCheck,
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());
  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<FeedbackContextValue['toast']>(
    (message, options) => {
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      const item: ToastItem = {
        id,
        message,
        title: options?.title,
        variant: options?.variant ?? 'success',
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      const timer = window.setTimeout(() => dismissToast(id), 4600);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    confirmResolverRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const finishConfirm = useCallback((result: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    resolver?.(result);
  }, []);

  useEffect(
    () => () => {
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
      confirmResolverRef.current?.(false);
    },
    []
  );

  useEffect(() => {
    if (!confirmState) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishConfirm(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmState, finishConfirm]);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="toast-stack" aria-live="polite" aria-atomic="false">
          {toasts.map((item) => {
            const IconComponent = TOAST_ICONS[item.variant];
            return (
              <div key={item.id} className={`toast toast-${item.variant}`} role="status">
                <IconComponent size={18} className="toast-icon" aria-hidden="true" />
                <div className="toast-body">
                  {item.title ? <p className="toast-title">{item.title}</p> : null}
                  <p className="toast-message">{item.message}</p>
                </div>
                <button
                  type="button"
                  className="toast-close"
                  aria-label="Tutup notifikasi"
                  onClick={() => dismissToast(item.id)}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body
      )}
      {confirmState
        ? createPortal(
            <div
              className="overlay confirm-overlay"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) finishConfirm(false);
              }}
            >
              <div
                className="confirm-box"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="confirm-dialog-title"
                aria-describedby={confirmState.message ? 'confirm-dialog-message' : undefined}
              >
                <h2 id="confirm-dialog-title" className="confirm-title">
                  {confirmState.title}
                </h2>
                {confirmState.message ? (
                  <p id="confirm-dialog-message" className="confirm-message">
                    {confirmState.message}
                  </p>
                ) : null}
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    autoFocus={Boolean(confirmState.destructive)}
                    onClick={() => finishConfirm(false)}
                  >
                    {confirmState.cancelLabel ?? 'Batal'}
                  </button>
                  <button
                    type="button"
                    className={`btn ${confirmState.destructive ? 'btn-danger' : 'btn-primary'}`}
                    autoFocus={!confirmState.destructive}
                    onClick={() => finishConfirm(true)}
                  >
                    {confirmState.confirmLabel ?? 'Lanjutkan'}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </FeedbackContext.Provider>
  );
}

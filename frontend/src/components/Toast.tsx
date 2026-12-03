import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { AlertTriangle, Check, Info, XCircle } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: string;
  message: string;
  type: ToastType;
  duration: number;
  avatar?: string;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType, duration?: number, avatar?: string) => void;
}

const ToastContext = createContext<ToastContextType>({ showToast: () => {} });

export const useToast = () => useContext(ToastContext);

const ICON_WELL_STYLES: Record<ToastType, string> = {
  success: 'bg-emerald-600/12 text-emerald-700 ring-1 ring-emerald-600/20',
  error: 'bg-rose-600/12 text-rose-700 ring-1 ring-rose-600/20',
  info: 'bg-sky-700/12 text-sky-800 ring-1 ring-sky-700/20',
  warning: 'bg-amber-600/14 text-amber-800 ring-1 ring-amber-600/22',
};

const TOAST_ICONS: Record<ToastType, React.ReactNode> = {
  success: <Check className="w-3.5 h-3.5" strokeWidth={2.4} />,
  error: <XCircle className="w-3.5 h-3.5" strokeWidth={2.1} />,
  info: <Info className="w-3.5 h-3.5" strokeWidth={2.1} />,
  warning: <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2.1} />,
};

export const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, id: `removing-${t.id}` } : t)));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== `removing-${id}`));
    }, 240);
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', duration: number = 3600, avatar?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const toast: Toast = { id, message, type, duration, avatar };

      setToasts((prev) => {
        const next = [...prev, toast];
        if (next.length > 4) {
          removeToast(next[0].id);
        }
        return next.slice(-4);
      });

      const timer = setTimeout(() => removeToast(id), duration);
      timers.current.set(id, timer);
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed top-16 sm:top-[74px] right-4 sm:right-6 z-[9999] flex flex-col items-end gap-2 pointer-events-none max-w-[min(360px,calc(100vw-2rem))]"
      >
        {toasts.map((toast) => {
          const isRemoving = toast.id.startsWith('removing-');
          return (
            <button
              key={toast.id}
              type="button"
              onClick={() => removeToast(isRemoving ? toast.id.replace('removing-', '') : toast.id)}
              className={`pointer-events-auto frosted-anchor flex items-center gap-3 pl-2.5 pr-4 py-2.5 rounded-2xl text-left cursor-pointer hover:brightness-[1.02] transition-all ${
                isRemoving ? 'toast-exit' : 'toast-enter'
              }`}
            >
              {toast.avatar ? (
                <img
                  src={toast.avatar}
                  alt=""
                  className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-white/80"
                />
              ) : (
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${ICON_WELL_STYLES[toast.type]}`}
                >
                  {TOAST_ICONS[toast.type]}
                </span>
              )}
              <span className="text-[13px] font-medium text-[#16222E] leading-snug">
                {toast.message}
              </span>
            </button>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

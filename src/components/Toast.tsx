import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, BellRing, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info' | 'order';

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; iconBg: string; iconColor: string; Icon: React.ElementType; role: 'status' | 'alert' }
> = {
  success: {
    border: 'border-emerald-200 bg-white',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-[#0C831F]',
    Icon: CheckCircle2,
    role: 'status',
  },
  error: {
    border: 'border-red-200 bg-white',
    iconBg: 'bg-red-50',
    iconColor: 'text-red-600',
    Icon: AlertCircle,
    role: 'alert',
  },
  warning: {
    border: 'border-amber-300 bg-amber-50',
    iconBg: 'bg-amber-100',
    iconColor: 'text-amber-700',
    Icon: AlertTriangle,
    role: 'alert',
  },
  info: {
    border: 'border-slate-200 bg-white',
    iconBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
    Icon: Info,
    role: 'status',
  },
  order: {
    border: 'border-emerald-300 bg-emerald-950 text-white',
    iconBg: 'bg-emerald-500/20',
    iconColor: 'text-emerald-300',
    Icon: BellRing,
    role: 'status',
  },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const variant: ToastVariant = input.variant || 'info';
      const duration =
        input.durationMs ??
        (variant === 'error' || variant === 'warning'
          ? 6000
          : variant === 'order'
            ? 6000
            : 3400);

      setToasts((prev) => [{ ...input, id, variant }, ...prev].slice(0, 4));

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
      timersRef.current.set(id, timer);
    },
    []
  );

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="no-print fixed top-16 right-4 z-[80] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.Icon;
          const isDark = toast.variant === 'order';
          return (
            <div
              key={toast.id}
              role={style.role}
              className={`pointer-events-auto rounded-xl border shadow-lg px-3.5 py-3 flex items-start gap-3 transition-all ${style.border}`}
            >
              <div
                className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center ${style.iconBg}`}
              >
                <Icon className={`w-4 h-4 ${style.iconColor}`} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className={`text-sm font-semibold leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {toast.title}
                </div>
                {toast.description && (
                  <p className={`text-xs mt-0.5 leading-relaxed ${isDark ? 'text-emerald-100/90' : 'text-slate-600'}`}>
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className={`p-1 rounded-md shrink-0 cursor-pointer ${
                  isDark ? 'text-emerald-200 hover:bg-white/10' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

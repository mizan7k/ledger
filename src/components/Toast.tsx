import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface Props {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null;
  return (
    <div className="no-print fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto animate-panel-settle flex items-start gap-2.5 px-4 py-3 rounded-xl border text-sm bg-white shadow-[0_8px_24px_-6px_rgba(15,26,23,0.12)] ${
            t.tone === 'error'
              ? 'border-red-200 text-red-900'
              : t.tone === 'success'
                ? 'border-emerald-200 text-[#0f1a17]'
                : 'border-[#dce4e0] text-[#0f1a17]'
          }`}
        >
          {t.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#b91c1c] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                t.tone === 'success' ? 'text-[#065f46]' : 'text-[#1d4ed8]'
              }`}
            />
          )}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="text-[#6a7c76] hover:text-[#0f1a17] shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

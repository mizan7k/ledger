import { AlertTriangle, X } from 'lucide-react';

export interface DeleteTarget {
  kind: 'payment' | 'unit' | 'expense' | 'meter' | 'template' | 'deed';
  id: string;
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
}

interface Props {
  target: DeleteTarget | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDeleteModal({ target, deleting, onCancel, onConfirm }: Props) {
  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
    >
      <div className="bg-white border border-slate-300 rounded-lg w-full max-w-md shadow-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-red-700" />
            </div>
            <div>
              <h2 id="confirm-delete-title" className="text-base font-semibold text-slate-900">
                {target.title}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">{target.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Close warning"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {target.details.length > 0 && (
            <dl className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
              {target.details.map((row) => (
                <div key={row.label} className="px-3.5 py-2 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className="font-medium text-slate-900 font-mono text-right truncate">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <p className="text-xs text-red-700 font-medium">
            This action is permanent and cannot be undone.
          </p>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={deleting}
              onClick={onCancel}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={onConfirm}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60"
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

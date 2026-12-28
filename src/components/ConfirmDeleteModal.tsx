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
      className="fixed inset-0 z-50 bg-[#0f1a17]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
    >
      <div className="bg-white border border-[#dce4e0] rounded-xl w-full max-w-md shadow-xl animate-panel-settle overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e8ede9] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-[#b91c1c]" />
            </div>
            <div>
              <h2 id="confirm-delete-title" className="text-base font-semibold font-display text-[#0f1a17]">
                {target.title}
              </h2>
              <p className="text-xs text-[#52635e] mt-0.5">{target.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="p-1 text-[#6a7c76] hover:text-[#0f1a17] rounded-md hover:bg-[#edf1ef] transition-colors"
            aria-label="Close warning"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {target.details.length > 0 && (
            <dl className="bg-[#f8faf9] border border-[#dce4e0] rounded-lg divide-y divide-[#edf1ef] text-xs">
              {target.details.map((row) => (
                <div key={row.label} className="px-3.5 py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#52635e]">{row.label}</dt>
                  <dd className="font-medium text-[#0f1a17] font-mono text-right truncate">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <p className="text-xs text-[#b91c1c] font-medium">
            This action is permanent and cannot be undone.
          </p>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#e8ede9]">
            <button
              type="button"
              disabled={deleting}
              onClick={onCancel}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-md hover:bg-[#edf1ef] disabled:opacity-60 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={onConfirm}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-white bg-[#b91c1c] rounded-md hover:bg-red-800 disabled:opacity-60 transition-colors"
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

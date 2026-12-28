import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatBillingMonth, getCurrentBillingMonth } from '../lib/format';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function stepMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return getCurrentBillingMonth();
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

interface Props {
  value: string;
  onChange: (nextMonth: string) => void;
}

export function MonthPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Number(value.split('-')[0]) || new Date().getFullYear());
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const y = Number(value.split('-')[0]);
    if (y) setViewYear(y);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const currentYm = getCurrentBillingMonth();
  const [selectedYear, selectedMonthNum] = value.split('-').map(Number);

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center">
      <div className="inline-flex items-center bg-white border border-[#dce4e0] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,26,23,0.03)]">
        <button
          type="button"
          onClick={() => onChange(stepMonth(value, -1))}
          aria-label="Previous month"
          className="px-2 py-1.5 text-[#52635e] hover:bg-[#f4f6f5] hover:text-[#0f1a17] border-r border-[#e8ede9] transition-colors min-h-[38px]"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="Select billing month"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#0f1a17] hover:bg-[#f8faf9] whitespace-nowrap transition-colors min-w-[96px] sm:min-w-[132px] justify-center min-h-[38px]"
        >
          <Calendar className="w-3.5 h-3.5 text-[#065f46] shrink-0 hidden sm:inline" />
          <span>{formatBillingMonth(value)}</span>
        </button>

        <button
          type="button"
          onClick={() => onChange(stepMonth(value, 1))}
          aria-label="Next month"
          className="px-2 py-1.5 text-[#52635e] hover:bg-[#f4f6f5] hover:text-[#0f1a17] border-l border-[#e8ede9] transition-colors min-h-[38px]"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && (
        <div className="animate-panel-settle absolute right-0 top-full mt-2 z-50 w-64 bg-white border border-[#dce4e0] rounded-xl shadow-[0_14px_32px_-8px_rgba(15,26,23,0.14)] p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              aria-label="Previous year"
              className="p-1.5 text-[#52635e] hover:bg-[#f4f6f5] hover:text-[#0f1a17] rounded-lg transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-[#0f1a17] font-mono tabular-nums">{viewYear}</span>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              aria-label="Next year"
              className="p-1.5 text-[#52635e] hover:bg-[#f4f6f5] hover:text-[#0f1a17] rounded-lg transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {SHORT_MONTHS.map((label, idx) => {
              const monthNum = idx + 1;
              const ym = `${viewYear}-${String(monthNum).padStart(2, '0')}`;
              const isSelected = viewYear === selectedYear && monthNum === selectedMonthNum;
              const isCurrent = ym === currentYm;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                  className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-[#065f46] text-white font-semibold'
                      : isCurrent
                        ? 'bg-[#ecfdf5] text-[#065f46] border border-[#a7f3d0] hover:bg-[#d1fae5]'
                        : 'text-[#33413d] hover:bg-[#f4f6f5]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="pt-2.5 border-t border-[#e8ede9] flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                onChange(currentYm);
                setOpen(false);
              }}
              className="font-semibold text-[#065f46] hover:text-[#047857] underline underline-offset-2"
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[#52635e] hover:text-[#0f1a17]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

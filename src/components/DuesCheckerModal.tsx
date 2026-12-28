import { useMemo, useState } from 'react';
import { CheckCircle2, Search, X } from 'lucide-react';
import type { PaymentRecord, PropertyRecord, UnitRecord } from '../types';
import {
  computeAllOutstandingDues,
  formatBDT,
  formatBillingMonth,
  type OutstandingDueItem,
} from '../lib/format';

interface Props {
  open: boolean;
  onClose: () => void;
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  selectedPropertyId: string;
  selectedMonth: string;
  onCollect: (unit: UnitRecord, billingMonth: string) => void;
  onWaive: (unit: UnitRecord, billingMonth: string, existingPayment: PaymentRecord | null) => void;
}

interface TenantDueGroup {
  unit: UnitRecord;
  propertyName: string;
  totalDue: number;
  totalOwnerDue: number;
  months: OutstandingDueItem[];
}

export function DuesCheckerModal({
  open,
  onClose,
  properties,
  units,
  payments,
  selectedPropertyId,
  selectedMonth,
  onCollect,
  onWaive,
}: Props) {
  const [selectedUnitId, setSelectedUnitId] = useState<'all' | string>('all');
  const [search, setSearch] = useState('');

  const allDues = useMemo(
    () =>
      computeAllOutstandingDues(units, payments, properties, selectedMonth, selectedPropertyId),
    [units, payments, properties, selectedMonth, selectedPropertyId]
  );

  const scopedOccupiedUnits = useMemo(
    () =>
      units
        .filter(
          (u) =>
            u.status === 'occupied' &&
            (selectedPropertyId === 'all' || u.propertyId === selectedPropertyId)
        )
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [units, selectedPropertyId]
  );

  const dueCountByUnit = useMemo(() => {
    const map = new Map<string, number>();
    allDues.forEach((d) => map.set(d.unit.id, (map.get(d.unit.id) || 0) + 1));
    return map;
  }, [allDues]);

  const filteredDues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDues.filter((item) => {
      if (selectedUnitId !== 'all' && item.unit.id !== selectedUnitId) return false;
      if (!q) return true;
      return (
        item.unit.unitLabel.toLowerCase().includes(q) ||
        (item.unit.tenantName || '').toLowerCase().includes(q) ||
        (item.unit.businessName || '').toLowerCase().includes(q) ||
        item.propertyName.toLowerCase().includes(q) ||
        item.billingMonth.includes(q) ||
        formatBillingMonth(item.billingMonth).toLowerCase().includes(q)
      );
    });
  }, [allDues, selectedUnitId, search]);

  const groupedByTenant = useMemo<TenantDueGroup[]>(() => {
    const map = new Map<string, TenantDueGroup>();
    for (const item of filteredDues) {
      const existing = map.get(item.unit.id);
      if (existing) {
        existing.months.push(item);
        existing.totalDue += item.due;
        existing.totalOwnerDue += item.ownerDue;
      } else {
        map.set(item.unit.id, {
          unit: item.unit,
          propertyName: item.propertyName,
          totalDue: item.due,
          totalOwnerDue: item.ownerDue,
          months: [item],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalDue - a.totalDue);
  }, [filteredDues]);

  const summary = useMemo(() => {
    const totalDue = filteredDues.reduce((s, d) => s + d.due, 0);
    const monthsSet = new Set(filteredDues.map((d) => d.billingMonth));
    return {
      totalDue,
      tenantCount: groupedByTenant.length,
      monthCount: monthsSet.size,
      itemCount: filteredDues.length,
    };
  }, [filteredDues, groupedByTenant.length]);

  if (!open) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-panel max-w-2xl animate-panel-settle">
        <div className="modal-header">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-[#0f1a17] truncate">
              Check for Due Payments
            </h2>
            <p className="text-xs text-[#52635e] mt-0.5 hidden sm:block">
              Inspect every tenant&apos;s unpaid and partial months across your recorded history and collect or waive directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#52635e] hover:bg-[#e8ede9] shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="modal-body space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-3 border border-[#dce4e0] rounded-xl divide-x divide-[#e8ede9] bg-[#f8faf9]">
            <div className="px-3.5 py-3">
              <div className="text-[11px] text-[#52635e]">Total Open Due</div>
              <div
                className={`text-sm sm:text-base font-mono font-bold tabular-nums mt-0.5 ${
                  summary.totalDue > 0 ? 'text-[#b91c1c]' : 'text-[#065f46]'
                }`}
              >
                {formatBDT(summary.totalDue)}
              </div>
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[11px] text-[#52635e]">Tenants with Dues</div>
              <div className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#0f1a17] mt-0.5">
                {summary.tenantCount}
              </div>
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[11px] text-[#52635e]">Months Affected</div>
              <div className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#0f1a17] mt-0.5">
                {summary.monthCount}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block">
              <span className="sr-only">Filter by tenant or unit</span>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17]"
              >
                <option value="all">All Tenants with Dues ({allDues.length} open)</option>
                {scopedOccupiedUnits.map((u) => {
                  const count = dueCountByUnit.get(u.id) || 0;
                  return (
                    <option key={u.id} value={u.id}>
                      {u.unitLabel} — {u.tenantName || 'Unnamed'} ({count} due month{count === 1 ? '' : 's'})
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="relative block">
              <span className="sr-only">Search dues</span>
              <Search className="w-3.5 h-3.5 text-[#6a7c76] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tenant, unit, or month..."
                className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17]"
              />
            </label>
          </div>

          {/* Tenant-grouped due months */}
          {groupedByTenant.length === 0 ? (
            <div className="border border-[#dce4e0] rounded-xl p-8 text-center space-y-1.5 bg-[#f8faf9]">
              <CheckCircle2 className="w-6 h-6 text-[#065f46] mx-auto" />
              <p className="text-sm font-medium text-[#0f1a17]">
                {selectedUnitId === 'all'
                  ? 'All dues are settled across recorded months.'
                  : 'No open dues found for this tenant.'}
              </p>
              <p className="text-xs text-[#52635e]">
                Any unpaid or partial balance will appear here automatically until collected or waived.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedByTenant.map((group) => (
                <div
                  key={group.unit.id}
                  className="border border-[#dce4e0] rounded-xl overflow-hidden bg-white"
                >
                  <div className="px-4 py-3 bg-[#f8faf9] border-b border-[#e8ede9] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0f1a17] truncate">
                        {group.unit.unitLabel} — {group.unit.tenantName || 'Unnamed Tenant'}
                      </div>
                      <div className="text-xs text-[#6a7c76]">
                        {group.propertyName} · {group.months.length} due month
                        {group.months.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <span className="text-[11px] font-sans text-[#6a7c76] block leading-tight">
                        Total Due
                      </span>
                      <span className="text-sm font-bold text-[#b91c1c]">
                        {formatBDT(group.totalDue)}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#edf1ef]">
                    {group.months.map((item) => (
                      <div
                        key={item.key}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-medium text-[#0f1a17]">
                              {formatBillingMonth(item.billingMonth)}
                            </span>
                            <span aria-hidden="true" className="text-[#dce4e0]">
                              ·
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                item.kind === 'partial'
                                  ? 'text-[#b45309]'
                                  : item.dueState === 'past_due'
                                    ? 'text-[#b91c1c]'
                                    : 'text-[#52635e]'
                              }`}
                            >
                              {item.kind === 'partial'
                                ? 'Partial'
                                : item.dueState === 'past_due'
                                  ? `Overdue (Due ${item.dueDay}th)`
                                  : `Due ${item.dueDay}th`}
                            </span>
                          </div>
                          <div className="text-xs text-[#52635e] font-mono tabular-nums">
                            Expected {formatBDT(item.expected)} · Paid {formatBDT(item.paid)}
                            {item.waived > 0 ? ` · Waived ${formatBDT(item.waived)}` : ''} · Due{' '}
                            <strong className="text-[#b91c1c]">{formatBDT(item.due)}</strong>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onWaive(item.unit, item.billingMonth, item.latestPayment);
                            }}
                            className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] whitespace-nowrap transition-colors"
                          >
                            Waive
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onCollect(item.unit, item.billingMonth);
                            }}
                            className="ui-btn-primary min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 text-xs rounded-lg whitespace-nowrap"
                          >
                            Collect {formatBDT(item.due)}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span className="text-xs text-[#52635e] mr-auto hidden sm:inline">
            {summary.itemCount} open balance{summary.itemCount === 1 ? '' : 's'} shown
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

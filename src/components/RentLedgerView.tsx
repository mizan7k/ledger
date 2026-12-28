import { useEffect, useMemo, useState } from 'react';
import { FileText, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
  UserSettingsRecord,
} from '../types';
import {
  computeAllOutstandingDues,
  computeReceiptDueBreakdown,
  computeUnitMonthBalance,
  formatBDT,
  formatBillingMonth,
  formatShortDate,
  getDueDateStatus,
} from '../lib/format';
import { generateTenantReceiptPDF } from '../lib/pdfGenerator';

type LedgerPerspective = 'manager' | 'tenant' | 'owner';

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  settings: UserSettingsRecord | null;
  selectedPropertyId: string;
  selectedMonth: string;
  requestedViewMode?: 'roll' | 'dues' | null;
  onViewModeRequestConsumed?: () => void;
  onAddPayment: (unit?: UnitRecord) => void;
  onOpenDuesChecker?: () => void;
  onCollectRemaining: (unit: UnitRecord, billingMonth: string) => void;
  onWaiveBalance: (unit: UnitRecord, billingMonth: string, existingPayment: PaymentRecord | null) => void;
  onEditPayment: (payment: PaymentRecord) => void;
  onDeletePayment: (payment: PaymentRecord) => void;
}

export function RentLedgerView({
  properties,
  units,
  payments,
  settings,
  selectedPropertyId,
  selectedMonth,
  requestedViewMode,
  onViewModeRequestConsumed,
  onAddPayment,
  onOpenDuesChecker,
  onCollectRemaining,
  onWaiveBalance,
  onEditPayment,
  onDeletePayment,
}: Props) {
  const [perspective, setPerspective] = useState<LedgerPerspective>('manager');
  const [viewMode, setViewMode] = useState<'roll' | 'dues'>('roll');
  const [filterMode, setFilterMode] = useState<'month' | 'range'>('month');
  const [dateFrom, setDateFrom] = useState(`${selectedMonth}-01`);
  const [dateTo, setDateTo] = useState(`${selectedMonth}-28`);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

  useEffect(() => {
    if (requestedViewMode) {
      setViewMode(requestedViewMode);
      onViewModeRequestConsumed?.();
    }
  }, [requestedViewMode, onViewModeRequestConsumed]);

  const scopedUnits = useMemo(
    () =>
      (selectedPropertyId === 'all'
        ? units
        : units.filter((u) => u.propertyId === selectedPropertyId)
      ).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [units, selectedPropertyId]
  );

  const filteredPayments = useMemo(() => {
    return payments
      .filter((p) => selectedPropertyId === 'all' || p.propertyId === selectedPropertyId)
      .filter((p) => {
        if (filterMode === 'month') return p.billingMonth === selectedMonth;
        return p.paymentDate >= dateFrom && p.paymentDate <= dateTo;
      })
      .filter((p) => {
        if (!search.trim()) return true;
        const unit = units.find((u) => u.id === p.unitId);
        const q = search.toLowerCase();
        return (
          p.receiptNumber.toLowerCase().includes(q) ||
          (unit?.unitLabel || '').toLowerCase().includes(q) ||
          (unit?.tenantName || '').toLowerCase().includes(q) ||
          (unit?.businessName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [payments, selectedPropertyId, filterMode, selectedMonth, dateFrom, dateTo, search, units]);

  const allOutstandingDues = useMemo(
    () =>
      computeAllOutstandingDues(units, payments, properties, selectedMonth, selectedPropertyId),
    [units, payments, properties, selectedMonth, selectedPropertyId]
  );

  const filteredDues = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allOutstandingDues;
    return allOutstandingDues.filter(
      (item) =>
        item.unit.unitLabel.toLowerCase().includes(q) ||
        (item.unit.tenantName || '').toLowerCase().includes(q) ||
        (item.unit.businessName || '').toLowerCase().includes(q) ||
        item.propertyName.toLowerCase().includes(q) ||
        item.billingMonth.includes(q) ||
        formatBillingMonth(item.billingMonth).toLowerCase().includes(q)
    );
  }, [allOutstandingDues, search]);

  const totalDueAmount = useMemo(
    () => filteredDues.reduce((s, item) => s + item.due, 0),
    [filteredDues]
  );

  const unitLedgerRows = useMemo(() => {
    if (filterMode !== 'month') return [];
    return scopedUnits
      .filter((u) => u.status === 'occupied')
      .map((u) => {
        const unitPays = payments.filter(
          (p) => p.unitId === u.id && p.billingMonth === selectedMonth
        );
        const bal = computeUnitMonthBalance(u, unitPays);
        const prop = properties.find((p) => p.id === u.propertyId);
        const dueDay = prop?.dueDay || 10;
        const dueState = getDueDateStatus(selectedMonth, dueDay);
        return {
          unit: u,
          propertyName: prop?.name || '',
          expected: bal.expected,
          paid: bal.paid,
          waived: bal.waived,
          waiveReasons: bal.waiveReasons,
          ownerPayout: bal.ownerPayout,
          markup: bal.markup,
          balance: bal.balance,
          state: bal.state,
          dueState,
          dueDay,
          latestPayment: bal.latestPayment,
        };
      })
      .filter((row) => {
        if (statusFilter !== 'all' && row.state !== statusFilter) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          row.unit.unitLabel.toLowerCase().includes(q) ||
          (row.unit.tenantName || '').toLowerCase().includes(q) ||
          (row.unit.businessName || '').toLowerCase().includes(q) ||
          row.propertyName.toLowerCase().includes(q)
        );
      });
  }, [scopedUnits, payments, properties, selectedMonth, filterMode, statusFilter, search]);

  const totals = useMemo(() => {
    const src = filteredPayments;
    return {
      tenantPaid: src.reduce((s, p) => s + p.tenantTotalPaid, 0),
      ownerPayout: src.reduce((s, p) => s + p.ownerPayoutAmount, 0),
      markup: src.reduce((s, p) => s + p.managerMarkup, 0),
      count: src.length,
    };
  }, [filteredPayments]);

  function handleDownloadReceipt(payment: PaymentRecord) {
    const unit = units.find((u) => u.id === payment.unitId);
    const prop = properties.find((p) => p.id === payment.propertyId);
    const lineItems: Array<{ description: string; amount: number }> = [
      { description: `Base Rent (${formatBillingMonth(payment.billingMonth)})`, amount: payment.baseRentPaid },
    ];
    if (payment.utilityPaid > 0) {
      lineItems.push({ description: 'Electricity / Utility Charge', amount: payment.utilityPaid });
    }
    if (payment.extraFeePaid > 0) {
      lineItems.push({ description: 'Additional / Adjustment Charges', amount: payment.extraFeePaid });
    }

    // Strictly isolated projection — no markup or owner payout fields
    const balanceSummary = computeReceiptDueBreakdown(unit, payment, payments, false);
    generateTenantReceiptPDF({
      receiptNumber: payment.receiptNumber,
      propertyName: prop?.name || 'Managed Property',
      propertyAddress: prop?.address || '',
      unitLabel: unit?.unitLabel || 'Unit',
      section: unit?.section || '',
      tenantName: unit?.tenantName || 'Valued Tenant',
      businessName: unit?.businessName || '',
      billingMonthLabel: formatBillingMonth(payment.billingMonth),
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      dueDay: prop?.dueDay || 10,
      lineItems,
      totalPaid: payment.tenantTotalPaid,
      waivedAmount: payment.waivedAmount || 0,
      waiveReason: payment.waiveReason || '',
      balanceSummary,
      tenantNote: payment.tenantNote || '',
      issuerName: settings?.managerName || 'Property Management',
      issuerPhone: settings?.managerPhone || '',
    });
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Toolbar & Perspective Switch */}
      <div className="ui-card p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
            {(
              [
                { id: 'manager', label: 'Manager Ledger' },
                { id: 'tenant', label: 'Tenant View' },
                { id: 'owner', label: 'Owner View' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPerspective(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  perspective === tab.id
                    ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                    : 'text-[#52635e] hover:text-[#0f1a17]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('roll')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  viewMode === 'roll'
                    ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                    : 'text-[#52635e] hover:text-[#0f1a17]'
                }`}
              >
                Unit Roll
              </button>
              <button
                type="button"
                onClick={() => setViewMode('dues')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  viewMode === 'dues'
                    ? 'bg-[#b45309] text-white font-semibold'
                    : allOutstandingDues.length > 0
                      ? 'text-[#b45309] hover:text-amber-950'
                      : 'text-[#52635e]'
                }`}
              >
                Due Payments{allOutstandingDues.length > 0 ? ` (${allOutstandingDues.length})` : ''}
              </button>
            </div>
            {viewMode === 'roll' && (
              <div className="flex items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilterMode('month')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    filterMode === 'month' ? 'bg-white text-[#0f1a17] font-semibold' : 'text-[#52635e]'
                  }`}
                >
                  Month-wise
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('range')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    filterMode === 'range' ? 'bg-white text-[#0f1a17] font-semibold' : 'text-[#52635e]'
                  }`}
                >
                  Custom Dates
                </button>
              </div>
            )}
            {onOpenDuesChecker && (
              <button
                type="button"
                onClick={onOpenDuesChecker}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                Check for Dues
                {allOutstandingDues.length > 0 ? ` (${allOutstandingDues.length})` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={() => onAddPayment()}
              className="ui-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#e8ede9]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6a7c76] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search unit, tenant, receipt..."
                className="pl-8 pr-3 py-1.5 text-xs border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17] w-60"
              />
            </div>

            {viewMode === 'roll' &&
              (filterMode === 'range' ? (
                <div className="flex items-center gap-2 text-xs text-[#52635e]">
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17]"
                  />
                  <span>to</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17]"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-1 p-0.5 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
                  {(['all', 'paid', 'partial', 'unpaid'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
                        statusFilter === st ? 'bg-white text-[#065f46] font-semibold' : 'text-[#52635e] hover:text-[#0f1a17]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums">
            {perspective !== 'owner' && (
              <span className="text-[#52635e]">
                Collected: <strong className="text-[#0f1a17]">{formatBDT(totals.tenantPaid)}</strong>
              </span>
            )}
            {perspective !== 'tenant' && (
              <span className="text-[#52635e]">
                Owner Payout: <strong className="text-[#0f1a17]">{formatBDT(totals.ownerPayout)}</strong>
              </span>
            )}
            {perspective === 'manager' && (
              <span className="text-[#1d4ed8]">
                Markup Kept: <strong>{formatBDT(totals.markup)}</strong>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Perspective Notice */}
      {perspective !== 'manager' && (
        <div className="px-4 py-2.5 rounded-xl border border-[#dce4e0] bg-[#f8faf9] text-xs text-[#33413d]">
          {perspective === 'tenant'
            ? 'Showing Tenant View — displays only original rent paid by tenants. Management markup and owner payout figures are hidden.'
            : 'Showing Owner View — displays only net amounts payable to the property owner. Tenant gross amounts and management markup are hidden.'}
        </div>
      )}

      {/* Cross-Month Outstanding Due Payments Queue */}
      {viewMode === 'dues' && (
        <section className="ui-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e8ede9] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#0f1a17]">
                All Open Due Payments (Oldest First)
              </h3>
              <p className="text-xs text-[#6a7c76] mt-0.5">
                Every unpaid or partial balance across your recorded months stays here until collected or waived.
              </p>
            </div>
            <div className="text-right text-xs font-mono tabular-nums">
              <span className="text-[#52635e]">Total Due: </span>
              <strong className="text-sm text-[#b91c1c]">{formatBDT(totalDueAmount)}</strong>
              <span className="text-[#6a7c76]"> · {filteredDues.length} item{filteredDues.length === 1 ? '' : 's'}</span>
            </div>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-[#edf1ef]">
            {filteredDues.map((item) => (
              <div key={item.key} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#0f1a17] truncate">
                      {item.unit.unitLabel} · {item.unit.tenantName || '—'}
                    </div>
                    <div className="text-xs text-[#6a7c76]">
                      {formatBillingMonth(item.billingMonth)} · {item.propertyName}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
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
                        ? 'Overdue'
                        : `Due ${item.dueDay}th`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs bg-[#f8faf9] border border-[#dce4e0] rounded-lg p-2.5">
                  <div>
                    <span className="text-[#6a7c76] block">Expected</span>
                    <span className="font-mono text-[#0f1a17] tabular-nums">{formatBDT(item.expected)}</span>
                  </div>
                  <div>
                    <span className="text-[#6a7c76] block">Paid So Far</span>
                    <span className="font-mono text-[#065f46] tabular-nums">{formatBDT(item.paid)}</span>
                  </div>
                  {item.waived > 0 && (
                    <div>
                      <span className="text-[#6a7c76] block">Waived</span>
                      <span className="font-mono text-[#33413d] tabular-nums">{formatBDT(item.waived)}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-[#6a7c76] block">Remaining Due</span>
                    <span className="font-mono font-bold text-[#b91c1c] tabular-nums">{formatBDT(item.due)}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onWaiveBalance(item.unit, item.billingMonth, item.latestPayment)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                  >
                    Waive Balance
                  </button>
                  <button
                    type="button"
                    onClick={() => onCollectRemaining(item.unit, item.billingMonth)}
                    className="ui-btn-primary min-h-[40px] px-3 py-1.5 text-xs rounded-lg"
                  >
                    Collect {formatBDT(item.due)}
                  </button>
                </div>
              </div>
            ))}
            {filteredDues.length === 0 && (
              <div className="p-8 text-center text-sm text-[#065f46]">
                All dues are settled across recorded months.
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                  <th className="text-left px-5 py-2.5">Month</th>
                  <th className="text-left px-3 py-2.5">Unit &amp; Tenant</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-right px-3 py-2.5">Expected</th>
                  <th className="text-right px-3 py-2.5">Paid</th>
                  <th className="text-right px-3 py-2.5">Waived</th>
                  <th className="text-right px-3 py-2.5">Due</th>
                  <th className="text-right px-5 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ef]">
                {filteredDues.map((item) => (
                  <tr key={item.key} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3 text-xs font-medium text-[#0f1a17] whitespace-nowrap">
                      {formatBillingMonth(item.billingMonth)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-[#0f1a17]">{item.unit.unitLabel}</div>
                      <div className="text-xs text-[#6a7c76]">
                        {item.unit.tenantName || '—'} · {item.propertyName}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={`font-medium ${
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
                            ? `Overdue (${item.dueDay}th)`
                            : `Due ${item.dueDay}th`}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#33413d]">
                      {formatBDT(item.expected)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#065f46]">
                      {formatBDT(item.paid)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#52635e]">
                      {item.waived > 0 ? formatBDT(item.waived) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-[#b91c1c]">
                      {formatBDT(item.due)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onWaiveBalance(item.unit, item.billingMonth, item.latestPayment)}
                          className="text-xs font-medium text-[#52635e] hover:text-[#0f1a17] underline underline-offset-2"
                        >
                          Waive
                        </button>
                        <button
                          type="button"
                          onClick={() => onCollectRemaining(item.unit, item.billingMonth)}
                          className="ui-btn-primary px-3 py-1.5 text-xs rounded-lg"
                        >
                          Collect {formatBDT(item.due)}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredDues.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-8 text-center text-sm text-[#065f46]">
                      All dues are settled across recorded months.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Month-wise Unit Collection Status Checklist */}
      {viewMode === 'roll' && filterMode === 'month' && (
        <section className="ui-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e8ede9] flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#0f1a17]">
              Unit Collection Roll · {formatBillingMonth(selectedMonth)}
            </h3>
            <span className="text-xs text-[#6a7c76]">{unitLedgerRows.length} units shown</span>
          </div>
          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-[#edf1ef]">
            {unitLedgerRows.map((row) => (
              <div key={row.unit.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#0f1a17] truncate">{row.unit.unitLabel}</div>
                    <div className="text-xs text-[#6a7c76] truncate">
                      {row.unit.tenantName || '—'} · {row.propertyName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        row.state === 'paid'
                          ? 'text-[#065f46]'
                          : row.state === 'partial'
                            ? 'text-[#b45309]'
                            : row.dueState === 'past_due'
                              ? 'text-[#b91c1c]'
                              : 'text-[#52635e]'
                      }`}
                    >
                      {row.state === 'paid'
                        ? 'Paid'
                        : row.state === 'partial'
                          ? 'Partial'
                          : row.dueState === 'past_due'
                            ? 'Overdue'
                            : `Due ${row.dueDay}th`}
                    </span>
                    {row.waived > 0 && (
                      <div className="text-[11px] font-medium text-[#52635e] mt-0.5">
                        Waived {formatBDT(row.waived)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs bg-[#f8faf9] border border-[#dce4e0] rounded-lg p-2.5">
                  <div>
                    <span className="text-[#6a7c76] block">Expected</span>
                    <span className="font-mono font-medium text-[#0f1a17] tabular-nums">
                      {formatBDT(perspective === 'owner' ? row.unit.ownerBaseRent : row.expected)}
                    </span>
                  </div>
                  {perspective !== 'owner' && (
                    <div>
                      <span className="text-[#6a7c76] block">Tenant Paid</span>
                      <span className="font-mono font-semibold text-[#0f1a17] tabular-nums">
                        {formatBDT(row.paid)}
                      </span>
                    </div>
                  )}
                  {perspective !== 'tenant' && (
                    <div>
                      <span className="text-[#6a7c76] block">Owner Payout</span>
                      <span className="font-mono font-medium text-[#0f1a17] tabular-nums">
                        {formatBDT(row.ownerPayout)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-[#6a7c76] block">Balance</span>
                    <span className="font-mono font-bold text-[#0f1a17] tabular-nums">
                      {perspective === 'owner'
                        ? formatBDT(Math.max(row.unit.ownerBaseRent - row.ownerPayout, 0))
                        : formatBDT(row.balance)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  {row.latestPayment && (
                    <button
                      type="button"
                      onClick={() => handleDownloadReceipt(row.latestPayment!)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#33413d] border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddPayment(row.unit)}
                    className="ui-btn-primary min-h-[40px] px-4 py-1.5 text-xs rounded-lg"
                  >
                    {row.state === 'paid' ? 'Add Extra' : 'Record Pay'}
                  </button>
                </div>
              </div>
            ))}
            {unitLedgerRows.length === 0 && (
              <div className="p-6 text-center text-sm text-[#6a7c76]">
                No matching units found for the selected filters.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                  <th className="text-left px-5 py-2.5">Unit / Shop</th>
                  <th className="text-left px-3 py-2.5">Tenant</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-right px-3 py-2.5">Expected</th>
                  {perspective !== 'owner' && (
                    <th className="text-right px-3 py-2.5">Tenant Paid</th>
                  )}
                  {perspective !== 'tenant' && (
                    <th className="text-right px-3 py-2.5">Owner Payout</th>
                  )}
                  {perspective === 'manager' && (
                    <th className="text-right px-3 py-2.5">Markup</th>
                  )}
                  <th className="text-right px-3 py-2.5">Balance</th>
                  <th className="text-right px-5 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ef]">
                {unitLedgerRows.map((row) => (
                  <tr key={row.unit.id} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[#0f1a17]">{row.unit.unitLabel}</div>
                      <div className="text-xs text-[#6a7c76]">
                        {row.propertyName} · {row.unit.section}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[#0f1a17]">{row.unit.tenantName || '—'}</div>
                      {row.unit.businessName && (
                        <div className="text-xs text-[#6a7c76]">{row.unit.businessName}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          row.state === 'paid'
                            ? 'text-[#065f46]'
                            : row.state === 'partial'
                              ? 'text-[#b45309]'
                              : row.dueState === 'past_due'
                                ? 'text-[#b91c1c]'
                                : 'text-[#52635e]'
                        }`}
                      >
                        {row.state === 'paid'
                          ? 'Paid'
                          : row.state === 'partial'
                            ? 'Partial'
                            : row.dueState === 'past_due'
                              ? `Overdue (${row.dueDay}th)`
                              : `Unpaid (Due ${row.dueDay}th)`}
                      </span>
                      {row.waived > 0 && (
                        <div
                          className="text-[11px] text-[#6a7c76] mt-0.5 font-normal truncate max-w-[180px]"
                          title={row.waiveReasons.join('; ')}
                        >
                          Waived {formatBDT(row.waived)}
                          {row.waiveReasons[0] ? ` · ${row.waiveReasons[0]}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#33413d]">
                      {formatBDT(perspective === 'owner' ? row.unit.ownerBaseRent : row.expected)}
                    </td>
                    {perspective !== 'owner' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#0f1a17]">
                        {formatBDT(row.paid)}
                      </td>
                    )}
                    {perspective !== 'tenant' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#0f1a17]">
                        {formatBDT(row.ownerPayout)}
                      </td>
                    )}
                    {perspective === 'manager' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#1d4ed8]">
                        {formatBDT(row.markup)}
                      </td>
                    )}
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#33413d]">
                      {perspective === 'owner'
                        ? formatBDT(Math.max(row.unit.ownerBaseRent - row.ownerPayout, 0))
                        : formatBDT(row.balance)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5">
                        {row.latestPayment && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(row.latestPayment!)}
                            title="Download Tenant Receipt PDF"
                            className="p-1.5 text-[#52635e] hover:text-[#0f1a17] hover:bg-[#edf1ef] rounded-md transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddPayment(row.unit)}
                          className="text-xs font-semibold text-[#065f46] hover:text-[#047857]"
                        >
                          {row.state === 'paid' ? 'Add Extra' : 'Pay'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {unitLedgerRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-5 py-8 text-center text-sm text-[#6a7c76]">
                      No matching units found for the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recorded Payment Transactions Log */}
      <section className="ui-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e8ede9] flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-[#0f1a17]">
            Payment Transactions ({filteredPayments.length})
          </h3>
          <span className="text-xs text-[#6a7c76]">
            {filterMode === 'month' ? formatBillingMonth(selectedMonth) : `${dateFrom} to ${dateTo}`}
          </span>
        </div>
        {/* Mobile Stacked Cards */}
        <div className="md:hidden divide-y divide-[#edf1ef]">
          {filteredPayments.map((p) => {
            const unit = units.find((u) => u.id === p.unitId);
            return (
              <div key={p.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#0f1a17] truncate">
                      {unit?.unitLabel || p.unitId} · {unit?.tenantName || '—'}
                    </div>
                    <div className="text-xs font-mono text-[#6a7c76]">
                      {p.receiptNumber} · {formatShortDate(p.paymentDate)}
                    </div>
                  </div>
                  <span className="text-xs uppercase font-medium text-[#52635e] shrink-0">
                    {p.paymentMethod}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {perspective !== 'owner' && (
                    <span>
                      Paid:{' '}
                      <strong className="font-mono text-sm text-[#0f1a17] tabular-nums">
                        {formatBDT(p.tenantTotalPaid)}
                      </strong>
                    </span>
                  )}
                  {perspective !== 'tenant' && (
                    <span>
                      Owner:{' '}
                      <strong className="font-mono text-[#0f1a17] tabular-nums">
                        {formatBDT(p.ownerPayoutAmount)}
                      </strong>
                    </span>
                  )}
                  {perspective === 'manager' && (
                    <span>
                      Markup:{' '}
                      <strong className="font-mono text-[#1d4ed8] tabular-nums">
                        {formatBDT(p.managerMarkup)}
                      </strong>
                    </span>
                  )}
                  {(p.waivedAmount || 0) > 0 && (
                    <span className="text-[#52635e]">
                      Waived:{' '}
                      <strong className="font-mono text-[#0f1a17] tabular-nums">
                        {formatBDT(p.waivedAmount || 0)}
                      </strong>
                      {p.waiveReason ? ` (${p.waiveReason})` : ''}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(p)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#33413d] border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPayment(p)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#33413d] border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePayment(p)}
                    aria-label="Delete payment"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#b91c1c] border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredPayments.length === 0 && (
            <div className="p-6 text-center text-sm text-[#6a7c76]">
              No payments recorded for this period yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                <th className="text-left px-5 py-2.5">Receipt / Date</th>
                <th className="text-left px-3 py-2.5">Unit &amp; Tenant</th>
                <th className="text-left px-3 py-2.5">Method</th>
                {perspective !== 'owner' && (
                  <th className="text-right px-3 py-2.5">Tenant Paid</th>
                )}
                {perspective !== 'tenant' && (
                  <th className="text-right px-3 py-2.5">Owner Payout</th>
                )}
                {perspective === 'manager' && (
                  <th className="text-right px-3 py-2.5">Your Markup</th>
                )}
                <th className="text-right px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ef]">
              {filteredPayments.map((p) => {
                const unit = units.find((u) => u.id === p.unitId);
                return (
                  <tr key={p.id} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3">
                      <div className="font-mono text-xs font-medium text-[#0f1a17]">
                        {p.receiptNumber}
                      </div>
                      <div className="text-xs text-[#6a7c76]">
                        {formatShortDate(p.paymentDate)} · {p.billingMonth}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[#0f1a17] font-medium">{unit?.unitLabel || p.unitId}</div>
                      <div className="text-xs text-[#6a7c76]">{unit?.tenantName || '—'}</div>
                    </td>
                    <td className="px-3 py-3 text-xs uppercase text-[#52635e]">
                      {p.paymentMethod}
                    </td>
                    {perspective !== 'owner' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#0f1a17]">
                        <div>{formatBDT(p.tenantTotalPaid)}</div>
                        {(p.waivedAmount || 0) > 0 && (
                          <div
                            title={p.waiveReason || 'Special consideration waiver'}
                            className="text-[11px] font-sans font-normal text-[#6a7c76]"
                          >
                            Waived {formatBDT(p.waivedAmount || 0)}
                          </div>
                        )}
                      </td>
                    )}
                    {perspective !== 'tenant' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#0f1a17]">
                        {formatBDT(p.ownerPayoutAmount)}
                      </td>
                    )}
                    {perspective === 'manager' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-medium text-[#1d4ed8]">
                        {formatBDT(p.managerMarkup)}
                      </td>
                    )}
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(p)}
                          title="Download Tenant Receipt PDF"
                          className="p-1.5 text-[#52635e] hover:text-[#0f1a17] hover:bg-[#edf1ef] rounded-md transition-colors"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditPayment(p)}
                          title="Edit payment"
                          className="p-1.5 text-[#52635e] hover:text-[#065f46] hover:bg-[#ecfdf5] rounded-md transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePayment(p)}
                          title="Delete payment"
                          className="p-1.5 text-[#52635e] hover:text-[#b91c1c] hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-sm text-[#6a7c76]">
                    No payments recorded for this period yet. Click &ldquo;Record Payment&rdquo; to log a collection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

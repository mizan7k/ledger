import { useMemo, useState } from 'react';
import { FileText, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
  UserSettingsRecord,
} from '../types';
import {
  formatBDT,
  formatBillingMonth,
  formatShortDate,
  getDueDateStatus,
  getUnitExpectedTotal,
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
  onAddPayment: (unit?: UnitRecord) => void;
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
  onAddPayment,
  onEditPayment,
  onDeletePayment,
}: Props) {
  const [perspective, setPerspective] = useState<LedgerPerspective>('manager');
  const [filterMode, setFilterMode] = useState<'month' | 'range'>('month');
  const [dateFrom, setDateFrom] = useState(`${selectedMonth}-01`);
  const [dateTo, setDateTo] = useState(`${selectedMonth}-28`);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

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

  const unitLedgerRows = useMemo(() => {
    if (filterMode !== 'month') return [];
    return scopedUnits
      .filter((u) => u.status === 'occupied')
      .map((u) => {
        const unitPays = payments.filter(
          (p) => p.unitId === u.id && p.billingMonth === selectedMonth
        );
        const expected = getUnitExpectedTotal(u);
        const paid = unitPays.reduce((s, p) => s + p.tenantTotalPaid, 0);
        const ownerPayout = unitPays.reduce((s, p) => s + p.ownerPayoutAmount, 0);
        const markup = unitPays.reduce((s, p) => s + p.managerMarkup, 0);
        const prop = properties.find((p) => p.id === u.propertyId);
        const dueDay = prop?.dueDay || 10;
        const dueState = getDueDateStatus(selectedMonth, dueDay);
        const state: 'paid' | 'partial' | 'unpaid' =
          paid >= expected && expected > 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
        return {
          unit: u,
          propertyName: prop?.name || '',
          expected,
          paid,
          ownerPayout,
          markup,
          balance: Math.max(expected - paid, 0),
          state,
          dueState,
          dueDay,
          latestPayment: unitPays[0] || null,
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
      tenantNote: payment.tenantNote || '',
      issuerName: settings?.managerName || 'Property Management',
      issuerPhone: settings?.managerPhone || '',
    });
  }

  return (
    <div className="space-y-5">
      {/* Toolbar & Perspective Switch */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFilterMode('month')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  filterMode === 'month' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                Month-wise
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('range')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  filterMode === 'range' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                Custom Dates
              </button>
            </div>
            <button
              type="button"
              onClick={() => onAddPayment()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search unit, tenant, receipt..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 w-60"
              />
            </div>

            {filterMode === 'range' ? (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white text-slate-900"
                />
                <span>to</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white text-slate-900"
                />
              </div>
            ) : (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(['all', 'paid', 'partial', 'unpaid'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded capitalize whitespace-nowrap ${
                      statusFilter === st ? 'bg-white text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-5 text-xs font-mono tabular-nums">
            {perspective !== 'owner' && (
              <span className="text-slate-700">
                Collected: <strong className="text-slate-900">{formatBDT(totals.tenantPaid)}</strong>
              </span>
            )}
            {perspective !== 'tenant' && (
              <span className="text-slate-700">
                Owner Payout: <strong className="text-slate-900">{formatBDT(totals.ownerPayout)}</strong>
              </span>
            )}
            {perspective === 'manager' && (
              <span className="text-blue-700">
                Markup Kept: <strong>{formatBDT(totals.markup)}</strong>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Perspective Notice */}
      {perspective !== 'manager' && (
        <div className="px-4 py-2.5 rounded-md border border-slate-200 bg-slate-100 text-xs text-slate-700">
          {perspective === 'tenant'
            ? 'Showing Tenant View — displays only original rent paid by tenants. Management markup and owner payout figures are hidden.'
            : 'Showing Owner View — displays only net amounts payable to the property owner. Tenant gross amounts and management markup are hidden.'}
        </div>
      )}

      {/* Month-wise Unit Collection Status Checklist */}
      {filterMode === 'month' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Unit Collection Roll · {formatBillingMonth(selectedMonth)}
            </h3>
            <span className="text-xs text-slate-500">{unitLedgerRows.length} units shown</span>
          </div>
          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-200">
            {unitLedgerRows.map((row) => (
              <div key={row.unit.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">{row.unit.unitLabel}</div>
                    <div className="text-xs text-slate-600 truncate">
                      {row.unit.tenantName || '—'} · {row.propertyName}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      row.state === 'paid'
                        ? 'text-emerald-700'
                        : row.state === 'partial'
                          ? 'text-amber-700'
                          : row.dueState === 'past_due'
                            ? 'text-red-700'
                            : 'text-slate-600'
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
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 border border-slate-200 rounded p-2.5">
                  <div>
                    <span className="text-slate-500 block">Expected</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {formatBDT(perspective === 'owner' ? row.unit.ownerBaseRent : row.expected)}
                    </span>
                  </div>
                  {perspective !== 'owner' && (
                    <div>
                      <span className="text-slate-500 block">Tenant Paid</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatBDT(row.paid)}
                      </span>
                    </div>
                  )}
                  {perspective !== 'tenant' && (
                    <div>
                      <span className="text-slate-500 block">Owner Payout</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatBDT(row.ownerPayout)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 block">Balance</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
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
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddPayment(row.unit)}
                    className="min-h-[40px] px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    {row.state === 'paid' ? 'Add Extra' : 'Record Pay'}
                  </button>
                </div>
              </div>
            ))}
            {unitLedgerRows.length === 0 && (
              <div className="p-6 text-center text-sm text-slate-500">
                No matching units found for the selected filters.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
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
              <tbody className="divide-y divide-slate-100">
                {unitLedgerRows.map((row) => (
                  <tr key={row.unit.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-slate-900">{row.unit.unitLabel}</div>
                      <div className="text-xs text-slate-500">
                        {row.propertyName} · {row.unit.section}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-900">{row.unit.tenantName || '—'}</div>
                      {row.unit.businessName && (
                        <div className="text-xs text-slate-500">{row.unit.businessName}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          row.state === 'paid'
                            ? 'text-emerald-700'
                            : row.state === 'partial'
                              ? 'text-amber-700'
                              : row.dueState === 'past_due'
                                ? 'text-red-700'
                                : 'text-slate-600'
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
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {formatBDT(perspective === 'owner' ? row.unit.ownerBaseRent : row.expected)}
                    </td>
                    {perspective !== 'owner' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatBDT(row.paid)}
                      </td>
                    )}
                    {perspective !== 'tenant' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatBDT(row.ownerPayout)}
                      </td>
                    )}
                    {perspective === 'manager' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-blue-700">
                        {formatBDT(row.markup)}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {perspective === 'owner'
                        ? formatBDT(Math.max(row.unit.ownerBaseRent - row.ownerPayout, 0))
                        : formatBDT(row.balance)}
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {row.latestPayment && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(row.latestPayment!)}
                            title="Download Tenant Receipt PDF"
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddPayment(row.unit)}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900"
                        >
                          {row.state === 'paid' ? 'Add Extra' : 'Pay'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {unitLedgerRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-500">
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
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Payment Transactions ({filteredPayments.length})
          </h3>
          <span className="text-xs text-slate-500">
            {filterMode === 'month' ? formatBillingMonth(selectedMonth) : `${dateFrom} to ${dateTo}`}
          </span>
        </div>
        {/* Mobile Stacked Cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {filteredPayments.map((p) => {
            const unit = units.find((u) => u.id === p.unitId);
            return (
              <div key={p.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">
                      {unit?.unitLabel || p.unitId} · {unit?.tenantName || '—'}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {p.receiptNumber} · {formatShortDate(p.paymentDate)}
                    </div>
                  </div>
                  <span className="text-xs uppercase font-medium text-slate-600 shrink-0">
                    {p.paymentMethod}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {perspective !== 'owner' && (
                    <span>
                      Paid:{' '}
                      <strong className="font-mono text-sm text-slate-900 tabular-nums">
                        {formatBDT(p.tenantTotalPaid)}
                      </strong>
                    </span>
                  )}
                  {perspective !== 'tenant' && (
                    <span>
                      Owner:{' '}
                      <strong className="font-mono text-slate-900 tabular-nums">
                        {formatBDT(p.ownerPayoutAmount)}
                      </strong>
                    </span>
                  )}
                  {perspective === 'manager' && (
                    <span>
                      Markup:{' '}
                      <strong className="font-mono text-blue-700 tabular-nums">
                        {formatBDT(p.managerMarkup)}
                      </strong>
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(p)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPayment(p)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePayment(p)}
                    aria-label="Delete payment"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-red-700 border border-red-200 rounded-md hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredPayments.length === 0 && (
            <div className="p-6 text-center text-sm text-slate-500">
              No payments recorded for this period yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="text-left px-5 py-2.5">Receipt / Date</th>
                <th className="text-left px-3 py-2.5">Unit & Tenant</th>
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
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.map((p) => {
                const unit = units.find((u) => u.id === p.unitId);
                return (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-2.5">
                      <div className="font-mono text-xs font-medium text-slate-900">
                        {p.receiptNumber}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatShortDate(p.paymentDate)} · {p.billingMonth}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-900 font-medium">{unit?.unitLabel || p.unitId}</div>
                      <div className="text-xs text-slate-500">{unit?.tenantName || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs uppercase text-slate-600">
                      {p.paymentMethod}
                    </td>
                    {perspective !== 'owner' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatBDT(p.tenantTotalPaid)}
                      </td>
                    )}
                    {perspective !== 'tenant' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {formatBDT(p.ownerPayoutAmount)}
                      </td>
                    )}
                    {perspective === 'manager' && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-blue-700">
                        {formatBDT(p.managerMarkup)}
                      </td>
                    )}
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(p)}
                          title="Download Tenant Receipt PDF"
                          className="p-1 text-slate-500 hover:text-slate-900"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditPayment(p)}
                          title="Edit payment"
                          className="p-1 text-slate-500 hover:text-blue-700"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePayment(p)}
                          title="Delete payment"
                          className="p-1 text-slate-500 hover:text-red-700"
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
                  <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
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

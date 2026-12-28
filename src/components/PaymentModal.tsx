import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import type {
  PaymentMethod,
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
  UserSettingsRecord,
} from '../types';
import {
  computeOwnerFirstAllocation,
  computeReceiptDueBreakdown,
  formatBDT,
  formatBillingMonth,
  generateReceiptNumber,
  getTodayISO,
  getUnitExpectedTotal,
  sumExtraFees,
} from '../lib/format';
import { generateTenantReceiptPDF } from '../lib/pdfGenerator';

interface Props {
  open: boolean;
  onClose: () => void;
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  settings?: UserSettingsRecord | null;
  selectedMonth: string;
  receiptPrefix: string;
  initialUnit?: UnitRecord | null;
  initialMonth?: string | null;
  prefillCollectRemaining?: boolean;
  prefillWaiveMode?: boolean;
  editingPayment?: PaymentRecord | null;
  onSave: (
    payload: Omit<PaymentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<PaymentRecord | void>;
}

export function PaymentModal({
  open,
  onClose,
  properties,
  units,
  payments,
  settings,
  selectedMonth,
  receiptPrefix,
  initialUnit,
  initialMonth,
  prefillCollectRemaining = false,
  prefillWaiveMode = false,
  editingPayment,
  onSave,
}: Props) {
  const [unitId, setUnitId] = useState('');
  const [billingMonth, setBillingMonth] = useState(selectedMonth);
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [receiptNumber, setReceiptNumber] = useState('');
  const [baseRentPaid, setBaseRentPaid] = useState(0);
  const [utilityPaid, setUtilityPaid] = useState(0);
  const [extraFeePaid, setExtraFeePaid] = useState(0);
  const [ownerPayoutAmount, setOwnerPayoutAmount] = useState(0);
  const [ownerManuallyEdited, setOwnerManuallyEdited] = useState(false);
  const [waiveEnabled, setWaiveEnabled] = useState(false);
  const [waivedAmount, setWaivedAmount] = useState(0);
  const [waiveReason, setWaiveReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tenantNote, setTenantNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedReceipt, setSavedReceipt] = useState<PaymentRecord | null>(null);

  useEffect(() => {
    if (!open) {
      setSavedReceipt(null);
      return;
    }

    setSavedReceipt(null);

    if (editingPayment) {
      const targetUnit = units.find((u) => u.id === editingPayment.unitId);
      const otherPays = payments.filter(
        (p) =>
          p.unitId === editingPayment.unitId &&
          p.billingMonth === editingPayment.billingMonth &&
          p.id !== editingPayment.id
      );
      const expected = targetUnit ? getUnitExpectedTotal(targetUnit) : editingPayment.expectedTotal;
      const otherSettled = otherPays.reduce(
        (s, p) => s + (Number(p.tenantTotalPaid) || 0) + (Number(p.waivedAmount) || 0),
        0
      );
      const existingWaived = Number(editingPayment.waivedAmount) || 0;
      const remainingAfterThis = Math.max(
        expected - (otherSettled + (Number(editingPayment.tenantTotalPaid) || 0) + existingWaived),
        0
      );

      setUnitId(editingPayment.unitId);
      setBillingMonth(editingPayment.billingMonth);
      setPaymentDate(editingPayment.paymentDate);
      setReceiptNumber(editingPayment.receiptNumber);
      setBaseRentPaid(editingPayment.baseRentPaid);
      setUtilityPaid(editingPayment.utilityPaid);
      setExtraFeePaid(editingPayment.extraFeePaid);
      setOwnerPayoutAmount(editingPayment.ownerPayoutAmount);
      setOwnerManuallyEdited(true);
      setPaymentMethod(editingPayment.paymentMethod);
      setTenantNote(editingPayment.tenantNote || '');
      setInternalNote(editingPayment.internalNote || '');

      if (prefillWaiveMode) {
        setWaiveEnabled(true);
        setWaivedAmount(existingWaived + remainingAfterThis);
        setWaiveReason(editingPayment.waiveReason || '');
      } else {
        setWaiveEnabled(existingWaived > 0 || Boolean(editingPayment.waiveReason));
        setWaivedAmount(existingWaived);
        setWaiveReason(editingPayment.waiveReason || '');
      }
      return;
    }

    const chosen = initialUnit || units.find((u) => u.status === 'occupied') || units[0];
    const targetMonth = initialMonth || selectedMonth;
    const existingPays = chosen
      ? payments.filter((p) => p.unitId === chosen.id && p.billingMonth === targetMonth)
      : [];
    const expected = chosen ? getUnitExpectedTotal(chosen) : 0;
    const alreadyPaid = existingPays.reduce((s, p) => s + (Number(p.tenantTotalPaid) || 0), 0);
    const alreadyWaived = existingPays.reduce((s, p) => s + (Number(p.waivedAmount) || 0), 0);
    const alreadyOwnerPaid = existingPays.reduce((s, p) => s + (Number(p.ownerPayoutAmount) || 0), 0);
    const remainingDue = Math.max(expected - alreadyPaid - alreadyWaived, 0);

    setUnitId(chosen?.id || '');
    setBillingMonth(targetMonth);
    setPaymentDate(getTodayISO());
    setReceiptNumber(generateReceiptNumber(receiptPrefix));
    setPaymentMethod('cash');
    setTenantNote('');
    setInternalNote('');
    setOwnerManuallyEdited(false);

    if (prefillWaiveMode && chosen) {
      setBaseRentPaid(0);
      setUtilityPaid(0);
      setExtraFeePaid(0);
      setOwnerPayoutAmount(0);
      setWaiveEnabled(true);
      setWaivedAmount(remainingDue);
      setWaiveReason('');
    } else if (prefillCollectRemaining && chosen && (alreadyPaid > 0 || alreadyWaived > 0)) {
      const alloc = computeOwnerFirstAllocation(chosen, alreadyOwnerPaid, remainingDue);
      setBaseRentPaid(remainingDue);
      setUtilityPaid(0);
      setExtraFeePaid(0);
      setOwnerPayoutAmount(alloc.ownerPayout);
      setWaiveEnabled(false);
      setWaivedAmount(0);
      setWaiveReason('');
    } else {
      const initialBase = chosen?.baseRent || 0;
      const initialUtil = chosen?.utilityFee || 0;
      const initialExtra = chosen ? sumExtraFees(chosen) : 0;
      const initialTotal = initialBase + initialUtil + initialExtra;
      const alloc = computeOwnerFirstAllocation(chosen, alreadyOwnerPaid, initialTotal);
      setBaseRentPaid(initialBase);
      setUtilityPaid(initialUtil);
      setExtraFeePaid(initialExtra);
      setOwnerPayoutAmount(alloc.ownerPayout);
      setWaiveEnabled(false);
      setWaivedAmount(0);
      setWaiveReason('');
    }
  }, [
    open,
    editingPayment,
    initialUnit,
    initialMonth,
    prefillCollectRemaining,
    prefillWaiveMode,
    units,
    payments,
    selectedMonth,
    receiptPrefix,
  ]);

  const selectedUnit = units.find((u) => u.id === unitId);

  const monthPriorSummary = useMemo(() => {
    if (!selectedUnit) {
      return {
        expected: 0,
        otherPaid: 0,
        otherWaived: 0,
        otherOwnerPaid: 0,
        remainingBeforeEntry: 0,
      };
    }
    const expected = getUnitExpectedTotal(selectedUnit);
    const otherPays = payments.filter(
      (p) =>
        p.unitId === selectedUnit.id &&
        p.billingMonth === billingMonth &&
        p.id !== editingPayment?.id
    );
    const otherPaid = otherPays.reduce((s, p) => s + (Number(p.tenantTotalPaid) || 0), 0);
    const otherWaived = otherPays.reduce((s, p) => s + (Number(p.waivedAmount) || 0), 0);
    const otherOwnerPaid = otherPays.reduce((s, p) => s + (Number(p.ownerPayoutAmount) || 0), 0);
    return {
      expected,
      otherPaid,
      otherWaived,
      otherOwnerPaid,
      remainingBeforeEntry: Math.max(expected - otherPaid - otherWaived, 0),
    };
  }, [selectedUnit, payments, billingMonth, editingPayment?.id]);

  const tenantTotalPaid =
    (Number(baseRentPaid) || 0) + (Number(utilityPaid) || 0) + (Number(extraFeePaid) || 0);

  // Pay-Owner-First auto-sync whenever paid amounts, unit, or month change (unless manually overridden)
  useEffect(() => {
    if (!open || ownerManuallyEdited || savedReceipt) return;
    const alloc = computeOwnerFirstAllocation(
      selectedUnit,
      monthPriorSummary.otherOwnerPaid,
      tenantTotalPaid
    );
    setOwnerPayoutAmount(alloc.ownerPayout);
  }, [open, ownerManuallyEdited, savedReceipt, selectedUnit, monthPriorSummary.otherOwnerPaid, tenantTotalPaid]);

  if (!open) return null;

  const expectedTotal = monthPriorSummary.expected;
  const safeWaived = waiveEnabled ? Math.max(Number(waivedAmount) || 0, 0) : 0;
  const effectiveOwnerPayout = Math.max(Number(ownerPayoutAmount) || 0, 0);
  const managerMarkup = Math.max(tenantTotalPaid - effectiveOwnerPayout, 0);
  const totalSettledForMonth =
    monthPriorSummary.otherPaid + monthPriorSummary.otherWaived + tenantTotalPaid + safeWaived;
  const remainingAfterSave = Math.max(expectedTotal - totalSettledForMonth, 0);

  const status: 'paid' | 'partial' | 'overdue' =
    expectedTotal > 0 && totalSettledForMonth >= expectedTotal
      ? 'paid'
      : totalSettledForMonth > 0
        ? 'partial'
        : 'overdue';

  function handleUnitChange(newUnitId: string) {
    setUnitId(newUnitId);
    setOwnerManuallyEdited(false);
    const u = units.find((item) => item.id === newUnitId);
    if (u) {
      const priorOwner = payments
        .filter((p) => p.unitId === u.id && p.billingMonth === billingMonth)
        .reduce((s, p) => s + (Number(p.ownerPayoutAmount) || 0), 0);
      const b = u.baseRent;
      const ut = u.utilityFee;
      const ex = sumExtraFees(u);
      setBaseRentPaid(b);
      setUtilityPaid(ut);
      setExtraFeePaid(ex);
      setOwnerPayoutAmount(computeOwnerFirstAllocation(u, priorOwner, b + ut + ex).ownerPayout);
      setWaiveEnabled(false);
      setWaivedAmount(0);
      setWaiveReason('');
    }
  }

  function handleMonthChange(newMonth: string) {
    setBillingMonth(newMonth);
    setOwnerManuallyEdited(false);
  }

  function handleResetOwnerAuto() {
    setOwnerManuallyEdited(false);
    const alloc = computeOwnerFirstAllocation(
      selectedUnit,
      monthPriorSummary.otherOwnerPaid,
      tenantTotalPaid
    );
    setOwnerPayoutAmount(alloc.ownerPayout);
  }

  function handleFillWaiveRemaining() {
    const stillOwed = Math.max(
      expectedTotal - (monthPriorSummary.otherPaid + monthPriorSummary.otherWaived + tenantTotalPaid),
      0
    );
    setWaiveEnabled(true);
    setWaivedAmount(stillOwed);
  }

  function handleFillRemainingCash() {
    const stillOwed = Math.max(
      expectedTotal - (monthPriorSummary.otherPaid + monthPriorSummary.otherWaived + safeWaived),
      0
    );
    setOwnerManuallyEdited(false);
    setBaseRentPaid(stillOwed);
    setUtilityPaid(0);
    setExtraFeePaid(0);
  }

  function handleDownloadSavedReceipt() {
    if (!savedReceipt) return;
    const unit = units.find((u) => u.id === savedReceipt.unitId);
    const prop = properties.find((p) => p.id === savedReceipt.propertyId);
    const lineItems = [
      {
        description: `Base Rent (${formatBillingMonth(savedReceipt.billingMonth)})`,
        amount: savedReceipt.baseRentPaid,
      },
    ];
    if (savedReceipt.utilityPaid > 0) {
      lineItems.push({
        description: 'Electricity / Utility Charge',
        amount: savedReceipt.utilityPaid,
      });
    }
    if (savedReceipt.extraFeePaid > 0) {
      lineItems.push({
        description: 'Additional / Adjustment Charges',
        amount: savedReceipt.extraFeePaid,
      });
    }

    const withCurrentPayment = payments.some((p) => p.id === savedReceipt.id)
      ? payments
      : [...payments, savedReceipt];
    const balanceSummary = computeReceiptDueBreakdown(unit, savedReceipt, withCurrentPayment, false);

    generateTenantReceiptPDF({
      receiptNumber: savedReceipt.receiptNumber,
      propertyName: prop?.name || 'Managed Property',
      propertyAddress: prop?.address || '',
      unitLabel: unit?.unitLabel || 'Unit',
      section: unit?.section || '',
      tenantName: unit?.tenantName || 'Valued Tenant',
      businessName: unit?.businessName || '',
      billingMonthLabel: formatBillingMonth(savedReceipt.billingMonth),
      paymentDate: savedReceipt.paymentDate,
      paymentMethod: savedReceipt.paymentMethod,
      dueDay: prop?.dueDay || 10,
      lineItems,
      totalPaid: savedReceipt.tenantTotalPaid,
      waivedAmount: savedReceipt.waivedAmount || 0,
      waiveReason: savedReceipt.waiveReason || '',
      balanceSummary,
      tenantNote: savedReceipt.tenantNote || '',
      issuerName: settings?.managerName || 'Property Management',
      issuerPhone: settings?.managerPhone || '',
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedUnit) return;
    setSaving(true);
    try {
      const payload: Omit<PaymentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
        propertyId: selectedUnit.propertyId,
        unitId: selectedUnit.id,
        billingMonth,
        paymentDate,
        receiptNumber: receiptNumber.trim() || generateReceiptNumber(receiptPrefix),
        baseRentPaid: Math.max(Number(baseRentPaid) || 0, 0),
        utilityPaid: Math.max(Number(utilityPaid) || 0, 0),
        extraFeePaid: Math.max(Number(extraFeePaid) || 0, 0),
        tenantTotalPaid,
        ownerPayoutAmount: effectiveOwnerPayout,
        managerMarkup: tenantTotalPaid - effectiveOwnerPayout,
        expectedTotal,
        waivedAmount: safeWaived,
        waiveReason: waiveEnabled ? waiveReason.trim().slice(0, 240) : '',
        paymentMethod,
        status,
        tenantNote: tenantNote.trim(),
        internalNote: internalNote.trim(),
      };
      const result = await onSave(payload, editingPayment?.id);
      if (result) {
        setSavedReceipt(result);
      } else {
        setSavedReceipt({
          id: editingPayment?.id || 'saved-local',
          ownerId: '',
          ...payload,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  // Confirmation view shown immediately after saving a payment or waiver
  if (savedReceipt) {
    const unit = units.find((u) => u.id === savedReceipt.unitId);
    const prop = properties.find((p) => p.id === savedReceipt.propertyId);
    const allPaysWithSaved = payments.some((p) => p.id === savedReceipt.id)
      ? payments
      : [...payments, savedReceipt];
    const summary = computeReceiptDueBreakdown(unit, savedReceipt, allPaysWithSaved, false);

    return (
      <div className="modal-backdrop">
        <div className="modal-panel max-w-md animate-panel-settle">
          <div className="modal-header">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4.5 h-4.5 text-[#065f46]" />
              </div>
              <h2 className="font-display text-base font-semibold text-[#0f1a17] truncate">
                {savedReceipt.waivedAmount && savedReceipt.tenantTotalPaid === 0
                  ? 'Waiver Saved'
                  : 'Payment Saved'}
              </h2>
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
            <div className="text-xs text-[#52635e] space-y-1">
              <div className="text-sm font-semibold text-[#0f1a17]">
                {unit?.unitLabel || 'Unit'} — {unit?.tenantName || 'Tenant'}
              </div>
              <div>
                {prop?.name} · {formatBillingMonth(savedReceipt.billingMonth)} · Receipt{' '}
                <span className="font-mono font-medium text-[#0f1a17]">
                  {savedReceipt.receiptNumber}
                </span>
              </div>
            </div>

            <div className="border border-[#dce4e0] rounded-xl divide-y divide-[#e8ede9] text-sm overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[#52635e]">Monthly Total</span>
                <span className="font-mono tabular-nums text-[#0f1a17]">
                  {formatBDT(summary.monthlyExpected)}
                </span>
              </div>
              {summary.priorPaid > 0 && (
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[#52635e]">Previously Paid</span>
                  <span className="font-mono tabular-nums text-[#0f1a17]">
                    {formatBDT(summary.priorPaid)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[#52635e]">Paid This Receipt</span>
                <span className="font-mono tabular-nums font-semibold text-[#065f46]">
                  {formatBDT(summary.paidNow)}
                </span>
              </div>
              {summary.waivedTotal > 0 && (
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[#52635e]">Waived</span>
                  <span className="font-mono tabular-nums text-[#33413d]">
                    - {formatBDT(summary.waivedTotal)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-3 bg-[#f8faf9]">
                <span className="font-semibold text-[#0f1a17]">Remaining Due</span>
                <span
                  className={`font-mono tabular-nums font-bold text-base ${
                    summary.remainingDue > 0 ? 'text-[#b91c1c]' : 'text-[#065f46]'
                  }`}
                >
                  {summary.remainingDue > 0
                    ? formatBDT(summary.remainingDue)
                    : '৳0 (Settled)'}
                </span>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] transition-colors"
            >
              Done
            </button>
            <button
              type="button"
              onClick={handleDownloadSavedReceipt}
              className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2 text-sm sm:text-xs rounded-lg"
            >
              <Download className="w-4 h-4" />
              Download Receipt PDF
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-panel max-w-xl animate-panel-settle">
        <div className="modal-header">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-[#0f1a17] truncate">
              {prefillWaiveMode
                ? 'Waive Remaining Rent Balance'
                : editingPayment
                  ? 'Edit Payment Record'
                  : 'Record Rent Payment'}
            </h2>
            <p className="text-xs text-[#52635e] mt-0.5 hidden sm:block">
              Owner share is funded first. Any unpaid gap is tracked as Remaining Due, separate from your markup.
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

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="modal-body space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#33413d]">Unit / Shop</span>
                <select
                  value={unitId}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  disabled={Boolean(editingPayment)}
                  required
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white text-[#0f1a17] disabled:bg-[#f4f6f5]"
                >
                  {units.map((u) => {
                    const p = properties.find((pr) => pr.id === u.propertyId);
                    return (
                      <option key={u.id} value={u.id}>
                        {p?.code || ''} · {u.unitLabel} — {u.tenantName || 'Vacant'} ({formatBDT(getUnitExpectedTotal(u))})
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Billing Month</span>
                <input
                  type="month"
                  value={billingMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  required
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Payment Date</span>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Receipt Number</span>
                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  required
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Payment Method</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                >
                  <option value="cash">Cash</option>
                  <option value="bank">Bank Transfer</option>
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="cheque">Cheque</option>
                </select>
              </label>
            </div>

            {/* Prior Balance Summary for this Unit & Month */}
            {(monthPriorSummary.otherPaid > 0 || monthPriorSummary.otherWaived > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950">
                <span className="font-mono tabular-nums">
                  {formatBillingMonth(billingMonth)} · Expected {formatBDT(expectedTotal)} · Already Paid{' '}
                  {formatBDT(monthPriorSummary.otherPaid)}
                  {monthPriorSummary.otherWaived > 0
                    ? ` · Waived ${formatBDT(monthPriorSummary.otherWaived)}`
                    : ''}{' '}
                  · Due <strong>{formatBDT(monthPriorSummary.remainingBeforeEntry)}</strong>
                </span>
                {monthPriorSummary.remainingBeforeEntry > 0 && (
                  <button
                    type="button"
                    onClick={handleFillRemainingCash}
                    className="font-semibold text-[#b45309] underline underline-offset-2 whitespace-nowrap"
                  >
                    Fill remaining
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#e8ede9]">
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Base Rent Paid (৳)</span>
                <input
                  type="number"
                  min={0}
                  value={baseRentPaid}
                  onChange={(e) => setBaseRentPaid(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#dce4e0] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Utility Paid (৳)</span>
                <input
                  type="number"
                  min={0}
                  value={utilityPaid}
                  onChange={(e) => setUtilityPaid(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#dce4e0] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Extra / Variable (৳)</span>
                <input
                  type="number"
                  min={0}
                  value={extraFeePaid}
                  onChange={(e) => setExtraFeePaid(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#dce4e0] rounded-lg"
                />
              </label>
            </div>

            {/* Waive Balance / Special Consideration */}
            <div className="border border-[#dce4e0] rounded-xl p-3.5 space-y-3 bg-[#f8faf9]">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#0f1a17]">
                  <input
                    type="checkbox"
                    checked={waiveEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setWaiveEnabled(next);
                      if (next && waivedAmount === 0) {
                        const stillOwed = Math.max(
                          expectedTotal -
                            (monthPriorSummary.otherPaid + monthPriorSummary.otherWaived + tenantTotalPaid),
                          0
                        );
                        setWaivedAmount(stillOwed);
                      }
                    }}
                    className="rounded border-[#dce4e0] accent-[#065f46]"
                  />
                  Waive part of rent (special consideration)
                </label>
                {remainingAfterSave > 0 && (
                  <button
                    type="button"
                    onClick={handleFillWaiveRemaining}
                    className="text-xs font-semibold text-[#065f46] hover:underline whitespace-nowrap"
                  >
                    Waive {formatBDT(remainingAfterSave)}
                  </button>
                )}
              </div>

              {waiveEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <label className="block">
                    <span className="text-xs font-medium text-[#33413d]">Waived Amount (৳)</span>
                    <input
                      type="number"
                      min={0}
                      value={waivedAmount}
                      onChange={(e) => setWaivedAmount(Number(e.target.value))}
                      className="mt-1 w-full px-3 py-2 bg-white text-sm font-mono tabular-nums border border-[#dce4e0] rounded-lg"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-[#33413d]">Reason for Waiver</span>
                    <input
                      type="text"
                      value={waiveReason}
                      onChange={(e) => setWaiveReason(e.target.value)}
                      placeholder="e.g., Special consideration / maintenance discount"
                      maxLength={240}
                      className="mt-1 w-full px-3 py-2 bg-white text-sm border border-[#dce4e0] rounded-lg"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Distinct Balance Due vs Dual-Ledger Split */}
            <div className="bg-[#f8faf9] border border-[#dce4e0] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0f1a17]">
                  Payment Balance &amp; Confidential Split
                </span>
                <span className="text-[#52635e]">
                  Status:{' '}
                  <strong
                    className={`uppercase ${
                      status === 'paid'
                        ? 'text-[#065f46]'
                        : status === 'partial'
                          ? 'text-[#b45309]'
                          : 'text-[#b91c1c]'
                    }`}
                  >
                    {status === 'paid' && safeWaived > 0
                      ? `Paid (Waived ${formatBDT(safeWaived)})`
                      : status === 'partial'
                        ? `Partial (Due ${formatBDT(remainingAfterSave)})`
                        : status}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <span className="text-xs text-[#52635e]">Paid Now</span>
                  <p className="mt-1 px-3 py-2 bg-white border border-[#dce4e0] rounded-lg text-sm font-mono tabular-nums font-semibold text-[#0f1a17]">
                    {formatBDT(tenantTotalPaid)}
                  </p>
                </div>

                <div>
                  <span
                    className={`text-xs font-medium ${
                      remainingAfterSave > 0 ? 'text-[#b91c1c]' : 'text-[#065f46]'
                    }`}
                  >
                    Remaining Due
                  </span>
                  <p
                    className={`mt-1 px-3 py-2 bg-white border rounded-lg text-sm font-mono tabular-nums font-bold ${
                      remainingAfterSave > 0
                        ? 'border-red-200 text-[#b91c1c]'
                        : 'border-emerald-200 text-[#065f46]'
                    }`}
                  >
                    {formatBDT(remainingAfterSave)}
                  </p>
                </div>

                <label className="block">
                  <span className="flex items-center justify-between gap-1 text-xs text-[#33413d] font-medium">
                    <span>Owner Payout</span>
                    {ownerManuallyEdited && (
                      <button
                        type="button"
                        onClick={handleResetOwnerAuto}
                        className="text-[11px] font-normal text-[#065f46] hover:underline whitespace-nowrap"
                      >
                        Reset to auto
                      </button>
                    )}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={ownerPayoutAmount}
                    onChange={(e) => {
                      setOwnerManuallyEdited(true);
                      setOwnerPayoutAmount(Number(e.target.value));
                    }}
                    className="mt-1 w-full px-3 py-2 bg-white text-sm font-mono tabular-nums border border-[#dce4e0] rounded-lg"
                  />
                </label>

                <div>
                  <span className="text-xs text-[#1d4ed8] font-medium">Your Markup Kept</span>
                  <p className="mt-1 px-3 py-2 bg-white border border-blue-200 rounded-lg text-sm font-mono tabular-nums font-semibold text-[#1d4ed8]">
                    {formatBDT(managerMarkup)}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-[#6a7c76]">
                Pay Owner first: Owner receives up to their agreed monthly share before any markup is kept. Remaining Due stays separate from markup.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Tenant Receipt Note (Printed)</span>
                <textarea
                  rows={2}
                  value={tenantNote}
                  onChange={(e) => setTenantNote(e.target.value)}
                  placeholder="Shown on Tenant Receipt PDF..."
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#dce4e0] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Internal Private Note (Hidden)</span>
                <textarea
                  rows={2}
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Private manager note..."
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#dce4e0] rounded-lg"
                />
              </label>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : prefillWaiveMode
                  ? 'Save Waiver'
                  : editingPayment
                    ? 'Save Changes'
                    : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

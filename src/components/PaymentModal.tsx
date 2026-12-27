import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  PaymentMethod,
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
} from '../types';
import {
  formatBDT,
  generateReceiptNumber,
  getTodayISO,
  getUnitExpectedTotal,
  sumExtraFees,
} from '../lib/format';

interface Props {
  open: boolean;
  onClose: () => void;
  properties: PropertyRecord[];
  units: UnitRecord[];
  selectedMonth: string;
  receiptPrefix: string;
  initialUnit?: UnitRecord | null;
  editingPayment?: PaymentRecord | null;
  onSave: (
    payload: Omit<PaymentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
}

export function PaymentModal({
  open,
  onClose,
  properties,
  units,
  selectedMonth,
  receiptPrefix,
  initialUnit,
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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tenantNote, setTenantNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingPayment) {
      setUnitId(editingPayment.unitId);
      setBillingMonth(editingPayment.billingMonth);
      setPaymentDate(editingPayment.paymentDate);
      setReceiptNumber(editingPayment.receiptNumber);
      setBaseRentPaid(editingPayment.baseRentPaid);
      setUtilityPaid(editingPayment.utilityPaid);
      setExtraFeePaid(editingPayment.extraFeePaid);
      setOwnerPayoutAmount(editingPayment.ownerPayoutAmount);
      setPaymentMethod(editingPayment.paymentMethod);
      setTenantNote(editingPayment.tenantNote || '');
      setInternalNote(editingPayment.internalNote || '');
      return;
    }

    const chosen = initialUnit || units.find((u) => u.status === 'occupied') || units[0];
    setUnitId(chosen?.id || '');
    setBillingMonth(selectedMonth);
    setPaymentDate(getTodayISO());
    setReceiptNumber(generateReceiptNumber(receiptPrefix));
    setBaseRentPaid(chosen?.baseRent || 0);
    setUtilityPaid(chosen?.utilityFee || 0);
    setExtraFeePaid(chosen ? sumExtraFees(chosen) : 0);
    setOwnerPayoutAmount(chosen?.ownerBaseRent || chosen?.baseRent || 0);
    setPaymentMethod('cash');
    setTenantNote('');
    setInternalNote('');
  }, [open, editingPayment, initialUnit, units, selectedMonth, receiptPrefix]);

  if (!open) return null;

  const selectedUnit = units.find((u) => u.id === unitId);
  const expectedTotal = selectedUnit ? getUnitExpectedTotal(selectedUnit) : 0;
  const tenantTotalPaid = (Number(baseRentPaid) || 0) + (Number(utilityPaid) || 0) + (Number(extraFeePaid) || 0);
  const managerMarkup = tenantTotalPaid - (Number(ownerPayoutAmount) || 0);
  const status =
    tenantTotalPaid >= expectedTotal && expectedTotal > 0 ? 'paid' : tenantTotalPaid > 0 ? 'partial' : 'overdue';

  function handleUnitChange(newUnitId: string) {
    setUnitId(newUnitId);
    const u = units.find((item) => item.id === newUnitId);
    if (u) {
      setBaseRentPaid(u.baseRent);
      setUtilityPaid(u.utilityFee);
      setExtraFeePaid(sumExtraFees(u));
      setOwnerPayoutAmount(u.ownerBaseRent);
    }
  }

  function applyMillenniumFebPreset() {
    setBaseRentPaid(26000);
    setUtilityPaid(0);
    setExtraFeePaid(4000);
    setOwnerPayoutAmount(26000);
    setTenantNote('Combined Jan (13,000) + Feb (13,000) rent plus 4,000 extra payment.');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedUnit) return;
    setSaving(true);
    try {
      await onSave(
        {
          propertyId: selectedUnit.propertyId,
          unitId: selectedUnit.id,
          billingMonth,
          paymentDate,
          receiptNumber: receiptNumber.trim() || generateReceiptNumber(receiptPrefix),
          baseRentPaid: Number(baseRentPaid) || 0,
          utilityPaid: Number(utilityPaid) || 0,
          extraFeePaid: Number(extraFeePaid) || 0,
          tenantTotalPaid,
          ownerPayoutAmount: Number(ownerPayoutAmount) || 0,
          managerMarkup,
          expectedTotal,
          paymentMethod,
          status,
          tenantNote: tenantNote.trim(),
          internalNote: internalNote.trim(),
        },
        editingPayment?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const isMillennium = selectedUnit && (selectedUnit.proposedNewRent || 0) > 0;

  return (
    <div className="modal-backdrop">
      <div className="modal-panel max-w-xl">
        <div className="modal-header">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {editingPayment ? 'Edit Payment Record' : 'Record Rent Payment'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
              Enter tenant amount and owner payout to compute your private markup automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="modal-body space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Unit / Shop</span>
              <select
                value={unitId}
                onChange={(e) => handleUnitChange(e.target.value)}
                disabled={Boolean(editingPayment)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white text-slate-900 disabled:bg-slate-50"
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
              <span className="text-xs font-medium text-slate-700">Billing Month</span>
              <input
                type="month"
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Payment Date</span>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Receipt Number</span>
              <input
                type="text"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Payment Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
              >
                <option value="cash">Cash</option>
                <option value="bank">Bank Transfer</option>
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="cheque">Cheque</option>
              </select>
            </label>
          </div>

          {isMillennium && !editingPayment && (
            <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs">
              <span className="text-slate-600">Special Schedule: Feb = 13k Jan + 13k Feb + 4k extra</span>
              <button
                type="button"
                onClick={applyMillenniumFebPreset}
                className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 ml-2"
              >
                Fill ৳30,000
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Base Rent Paid (৳)</span>
              <input
                type="number"
                min={0}
                value={baseRentPaid}
                onChange={(e) => setBaseRentPaid(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Utility Paid (৳)</span>
              <input
                type="number"
                min={0}
                value={utilityPaid}
                onChange={(e) => setUtilityPaid(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Extra / Variable (৳)</span>
              <input
                type="number"
                min={0}
                value={extraFeePaid}
                onChange={(e) => setExtraFeePaid(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </label>
          </div>

          {/* Dual Ledger Confidential Split */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Dual-Ledger Split (Confidential)</span>
              <span className="text-slate-500">Status: <strong className="uppercase">{status}</strong></span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <span className="text-xs text-slate-500">Tenant Receipt Total</span>
                <p className="mt-1 px-3 py-2 bg-white border border-slate-200 rounded-md text-sm font-mono tabular-nums font-semibold text-slate-900">
                  {formatBDT(tenantTotalPaid)}
                </p>
              </div>
              <label className="block">
                <span className="text-xs text-slate-700 font-medium">Owner Payout (৳)</span>
                <input
                  type="number"
                  min={0}
                  value={ownerPayoutAmount}
                  onChange={(e) => setOwnerPayoutAmount(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 bg-white text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                />
              </label>
              <div>
                <span className="text-xs text-blue-700 font-medium">Your Markup Kept</span>
                <p className="mt-1 px-3 py-2 bg-white border border-blue-200 rounded-md text-sm font-mono tabular-nums font-semibold text-blue-700">
                  {formatBDT(managerMarkup, true)}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Tenant Receipt Note (Printed)</span>
              <textarea
                rows={2}
                value={tenantNote}
                onChange={(e) => setTenantNote(e.target.value)}
                placeholder="Shown on Tenant Receipt PDF..."
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Internal Private Note (Hidden)</span>
              <textarea
                rows={2}
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value)}
                placeholder="Private manager note..."
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </label>
          </div>

          </div>

          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingPayment ? 'Save Changes' : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

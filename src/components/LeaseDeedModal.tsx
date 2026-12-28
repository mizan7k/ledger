import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import type {
  LeaseAgreementRecord,
  LeaseAgreementStatus,
  PropertyRecord,
  UnitRecord,
} from '../types';
import { DEFAULT_CLAUSES_BN, DEFAULT_CLAUSES_EN } from '../lib/docTranslations';

interface Props {
  open: boolean;
  onClose: () => void;
  properties: PropertyRecord[];
  units: UnitRecord[];
  editing: LeaseAgreementRecord | null;
  seedFromUnit?: UnitRecord | null;
  isRenewal?: boolean;
  onSave: (
    data: Omit<LeaseAgreementRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
}

export function LeaseDeedModal({
  open,
  onClose,
  properties,
  units,
  editing,
  seedFromUnit,
  isRenewal = false,
  onSave,
}: Props) {
  const [propertyId, setPropertyId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [agreementNumber, setAgreementNumber] = useState('');
  const [status, setStatus] = useState<LeaseAgreementStatus>('active');

  const [landlordName, setLandlordName] = useState('');
  const [landlordFatherName, setLandlordFatherName] = useState('');
  const [landlordNid, setLandlordNid] = useState('');
  const [landlordAddress, setLandlordAddress] = useState('');

  const [tenantName, setTenantName] = useState('');
  const [tenantFatherName, setTenantFatherName] = useState('');
  const [tenantNid, setTenantNid] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantAddress, setTenantAddress] = useState('');
  const [businessName, setBusinessName] = useState('');

  const [stampNumber, setStampNumber] = useState('');
  const [notaryDate, setNotaryDate] = useState('');
  const [notaryRef, setNotaryRef] = useState('');
  const [witness1, setWitness1] = useState('');
  const [witness2, setWitness2] = useState('');

  const [startDate, setStartDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [monthlyRent, setMonthlyRent] = useState(0);
  const [utilityFee, setUtilityFee] = useState(0);
  const [noticePeriodMonths, setNoticePeriodMonths] = useState(3);
  const [advanceRequired, setAdvanceRequired] = useState(0);
  const [advancePaid, setAdvancePaid] = useState(0);
  const [proposedNewRent, setProposedNewRent] = useState(0);

  const [clauses, setClauses] = useState<string[]>(DEFAULT_CLAUSES_EN);
  const [newClause, setNewClause] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (editing && !isRenewal) {
      setPropertyId(editing.propertyId);
      setUnitId(editing.unitId);
      setAgreementNumber(editing.agreementNumber);
      setStatus(editing.status);
      setLandlordName(editing.landlordName);
      setLandlordFatherName(editing.landlordFatherName || '');
      setLandlordNid(editing.landlordNid || '');
      setLandlordAddress(editing.landlordAddress || '');
      setTenantName(editing.tenantName);
      setTenantFatherName(editing.tenantFatherName || '');
      setTenantNid(editing.tenantNid || '');
      setTenantPhone(editing.tenantPhone || '');
      setTenantAddress(editing.tenantAddress || '');
      setBusinessName(editing.businessName || '');
      setStampNumber(editing.stampNumber || '');
      setNotaryDate(editing.notaryDate || '');
      setNotaryRef(editing.notaryRef || '');
      setWitness1(editing.witness1 || '');
      setWitness2(editing.witness2 || '');
      setStartDate(editing.startDate || '');
      setExpiryDate(editing.expiryDate || '');
      setMonthlyRent(editing.monthlyRent);
      setUtilityFee(editing.utilityFee);
      setNoticePeriodMonths(editing.noticePeriodMonths);
      setAdvanceRequired(editing.advanceRequired || 0);
      setAdvancePaid(editing.advancePaid || 0);
      setProposedNewRent(editing.proposedNewRent || 0);
      setClauses(editing.clauses.length > 0 ? [...editing.clauses] : [...DEFAULT_CLAUSES_EN]);
      setNotes(editing.notes || '');
      return;
    }

    if (editing && isRenewal) {
      setPropertyId(editing.propertyId);
      setUnitId(editing.unitId);
      setAgreementNumber(`${editing.agreementNumber}-R${new Date().getFullYear()}`);
      setStatus('active');
      setLandlordName(editing.landlordName);
      setLandlordFatherName(editing.landlordFatherName || '');
      setLandlordNid(editing.landlordNid || '');
      setLandlordAddress(editing.landlordAddress || '');
      setTenantName(editing.tenantName);
      setTenantFatherName(editing.tenantFatherName || '');
      setTenantNid(editing.tenantNid || '');
      setTenantPhone(editing.tenantPhone || '');
      setTenantAddress(editing.tenantAddress || '');
      setBusinessName(editing.businessName || '');
      setStampNumber('');
      setNotaryDate('');
      setNotaryRef('');
      setWitness1(editing.witness1 || '');
      setWitness2(editing.witness2 || '');
      setStartDate(editing.expiryDate || '');
      setExpiryDate('');
      setMonthlyRent(editing.proposedNewRent || editing.monthlyRent);
      setUtilityFee(editing.utilityFee);
      setNoticePeriodMonths(editing.noticePeriodMonths);
      setAdvanceRequired(editing.advanceRequired || 0);
      setAdvancePaid(editing.advancePaid || 0);
      setProposedNewRent(0);
      setClauses(editing.clauses.length > 0 ? [...editing.clauses] : [...DEFAULT_CLAUSES_EN]);
      setNotes(`Renewed from ${editing.agreementNumber}`);
      return;
    }

    const u = seedFromUnit || units[0];
    const p = properties.find((pr) => pr.id === u?.propertyId) || properties[0];
    setPropertyId(p?.id || '');
    setUnitId(u?.id || '');
    const code = p?.code || 'PROP';
    const unitTag = (u?.unitLabel || 'UNIT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
    setAgreementNumber(`DEED-${code}-${unitTag}-${new Date().getFullYear()}`);
    setStatus('active');
    setLandlordName(p?.ownerName || 'Property Owner');
    setLandlordFatherName('');
    setLandlordNid('');
    setLandlordAddress(p?.address || '');
    setTenantName(u?.tenantName || '');
    setTenantFatherName('');
    setTenantNid('');
    setTenantPhone(u?.tenantPhone || '');
    setTenantAddress('');
    setBusinessName(u?.businessName || '');
    setStampNumber('');
    setNotaryDate('');
    setNotaryRef('');
    setWitness1('');
    setWitness2('');
    setStartDate(u?.deedStartDate || '');
    setExpiryDate(u?.deedExpiryDate || '');
    setMonthlyRent(u?.baseRent || 0);
    setUtilityFee(u?.utilityFee || 0);
    setNoticePeriodMonths(u?.noticePeriodMonths ?? 3);
    setAdvanceRequired(u?.advanceRequired || 0);
    setAdvancePaid(u?.advancePaid || 0);
    setProposedNewRent(u?.proposedNewRent || 0);
    setClauses([...DEFAULT_CLAUSES_EN]);
    setNotes(u?.scheduleNote || '');
  }, [open, editing, isRenewal, seedFromUnit, properties, units]);

  if (!open) return null;

  const propUnits = units.filter((u) => !propertyId || u.propertyId === propertyId);

  function handleSelectUnit(nextUnitId: string) {
    setUnitId(nextUnitId);
    const u = units.find((item) => item.id === nextUnitId);
    if (!u) return;
    setPropertyId(u.propertyId);
    if (!editing) {
      setTenantName(u.tenantName || '');
      setTenantPhone(u.tenantPhone || '');
      setBusinessName(u.businessName || '');
      setMonthlyRent(u.baseRent || 0);
      setUtilityFee(u.utilityFee || 0);
      setNoticePeriodMonths(u.noticePeriodMonths ?? 3);
      setAdvanceRequired(u.advanceRequired || 0);
      setAdvancePaid(u.advancePaid || 0);
      setProposedNewRent(u.proposedNewRent || 0);
      setStartDate(u.deedStartDate || '');
      setExpiryDate(u.deedExpiryDate || '');
    }
  }

  function addClause() {
    const trimmed = newClause.trim();
    if (!trimmed || clauses.length >= 30) return;
    setClauses((prev) => [...prev, trimmed]);
    setNewClause('');
  }

  function moveClause(index: number, delta: number) {
    setClauses((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!propertyId || !unitId || !agreementNumber.trim() || !landlordName.trim() || !tenantName.trim()) {
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          propertyId,
          unitId,
          agreementNumber: agreementNumber.trim().slice(0, 80),
          status,
          landlordName: landlordName.trim().slice(0, 120),
          landlordFatherName: landlordFatherName.trim().slice(0, 120),
          landlordNid: landlordNid.trim().slice(0, 64),
          landlordAddress: landlordAddress.trim().slice(0, 240),
          tenantName: tenantName.trim().slice(0, 120),
          tenantFatherName: tenantFatherName.trim().slice(0, 120),
          tenantNid: tenantNid.trim().slice(0, 64),
          tenantPhone: tenantPhone.trim().slice(0, 32),
          tenantAddress: tenantAddress.trim().slice(0, 240),
          businessName: businessName.trim().slice(0, 120),
          stampNumber: stampNumber.trim().slice(0, 80),
          notaryDate: notaryDate.trim().slice(0, 32),
          notaryRef: notaryRef.trim().slice(0, 120),
          witness1: witness1.trim().slice(0, 160),
          witness2: witness2.trim().slice(0, 160),
          startDate: startDate.trim().slice(0, 32),
          expiryDate: expiryDate.trim().slice(0, 32),
          monthlyRent: Math.max(Number(monthlyRent) || 0, 0),
          utilityFee: Math.max(Number(utilityFee) || 0, 0),
          noticePeriodMonths: Math.min(Math.max(Number(noticePeriodMonths) || 0, 0), 24),
          advanceRequired: Math.max(Number(advanceRequired) || 0, 0),
          advancePaid: Math.max(Number(advancePaid) || 0, 0),
          proposedNewRent: Math.max(Number(proposedNewRent) || 0, 0),
          clauses: clauses.map((c) => c.trim()).filter(Boolean).slice(0, 30),
          notes: notes.trim().slice(0, 500),
        },
        editing && !isRenewal ? editing.id : undefined
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-panel sm:max-w-3xl animate-panel-settle">
        <div className="modal-header">
          <h2 className="text-base font-semibold font-display text-[#0f1a17] truncate">
            {isRenewal
              ? 'Renew Lease & Create New Deed'
              : editing
                ? `Edit Deed — ${editing.agreementNumber}`
                : 'New Notarized Lease / Deed Record'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-md hover:bg-[#edf1ef] shrink-0 transition-colors"
            aria-label="Close deed editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 text-xs">
          <div className="modal-body space-y-5">
          {/* Allocation & Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="block sm:col-span-2">
              <span className="font-medium text-[#33413d]">Property</span>
              <select
                value={propertyId}
                onChange={(e) => {
                  setPropertyId(e.target.value);
                  const first = units.find((u) => u.propertyId === e.target.value);
                  if (first) handleSelectUnit(first.id);
                }}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md bg-white text-[#0f1a17]"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="font-medium text-[#33413d]">Unit / Shop</span>
              <select
                value={unitId}
                onChange={(e) => handleSelectUnit(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md bg-white text-[#0f1a17]"
              >
                {propUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unitLabel} — {u.tenantName || 'Vacant'}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-3">
              <span className="font-medium text-[#33413d]">Agreement / Deed Reference No</span>
              <input
                type="text"
                value={agreementNumber}
                onChange={(e) => setAgreementNumber(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LeaseAgreementStatus)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md bg-white text-[#0f1a17]"
              >
                <option value="active">Active (Current)</option>
                <option value="archived">Archived History</option>
              </select>
            </label>
          </div>

          {/* Parties */}
          <div className="pt-4 border-t border-[#e8ede9] grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#0f1a17]">Landlord / Owner (First Party)</h3>
              <input
                type="text"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                placeholder="Full Name *"
                required
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <input
                type="text"
                value={landlordFatherName}
                onChange={(e) => setLandlordFatherName(e.target.value)}
                placeholder="Father's Name"
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <input
                type="text"
                value={landlordNid}
                onChange={(e) => setLandlordNid(e.target.value)}
                placeholder="NID / Passport Number"
                className="w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <input
                type="text"
                value={landlordAddress}
                onChange={(e) => setLandlordAddress(e.target.value)}
                placeholder="Permanent Address"
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#0f1a17]">Tenant (Second Party)</h3>
              <input
                type="text"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                placeholder="Full Name *"
                required
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <input
                type="text"
                value={tenantFatherName}
                onChange={(e) => setTenantFatherName(e.target.value)}
                placeholder="Father's Name"
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={tenantNid}
                  onChange={(e) => setTenantNid(e.target.value)}
                  placeholder="NID / Passport"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
                <input
                  type="text"
                  value={tenantPhone}
                  onChange={(e) => setTenantPhone(e.target.value)}
                  placeholder="Phone"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </div>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Business Name / Purpose (Optional)"
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <input
                type="text"
                value={tenantAddress}
                onChange={(e) => setTenantAddress(e.target.value)}
                placeholder="Permanent Address"
                className="w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </div>
          </div>

          {/* Legal Execution */}
          <div className="pt-4 border-t border-[#e8ede9] space-y-2.5">
            <h3 className="text-xs font-semibold text-[#0f1a17]">Stamp, Notary / Magistrate &amp; Witnesses</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="font-medium text-[#33413d]">Stamp Number</span>
                <input
                  type="text"
                  value={stampNumber}
                  onChange={(e) => setStampNumber(e.target.value)}
                  placeholder="e.g., NJ-300-XXXX"
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#33413d]">Notary Date</span>
                <input
                  type="date"
                  value={notaryDate}
                  onChange={(e) => setNotaryDate(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#33413d]">Notary / Court Ref</span>
                <input
                  type="text"
                  value={notaryRef}
                  onChange={(e) => setNotaryRef(e.target.value)}
                  placeholder="Magistrate / Serial No"
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </label>
              <label className="block sm:col-span-3 md:col-span-1">
                <span className="font-medium text-[#33413d]">Witness 1 (Name &amp; Phone)</span>
                <input
                  type="text"
                  value={witness1}
                  onChange={(e) => setWitness1(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </label>
              <label className="block sm:col-span-3 md:col-span-2">
                <span className="font-medium text-[#33413d]">Witness 2 (Name &amp; Phone)</span>
                <input
                  type="text"
                  value={witness2}
                  onChange={(e) => setWitness2(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
                />
              </label>
            </div>
          </div>

          {/* Financial & Term Details */}
          <div className="pt-4 border-t border-[#e8ede9] grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="block">
              <span className="font-medium text-[#33413d]">Start Date</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Expiry Date</span>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Notice (Months)</span>
              <input
                type="number"
                min={0}
                max={24}
                value={noticePeriodMonths}
                onChange={(e) => setNoticePeriodMonths(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Monthly Rent (৳)</span>
              <input
                type="number"
                min={0}
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Utility Fee (৳)</span>
              <input
                type="number"
                min={0}
                value={utilityFee}
                onChange={(e) => setUtilityFee(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Advance Required (৳)</span>
              <input
                type="number"
                min={0}
                value={advanceRequired}
                onChange={(e) => setAdvanceRequired(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Advance Paid (৳)</span>
              <input
                type="number"
                min={0}
                value={advancePaid}
                onChange={(e) => setAdvancePaid(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#33413d]">Proposed Renewal (৳)</span>
              <input
                type="number"
                min={0}
                value={proposedNewRent}
                onChange={(e) => setProposedNewRent(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
          </div>

          {/* Custom Editable Clauses */}
          <div className="pt-4 border-t border-[#e8ede9] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#0f1a17]">
                Legal Terms &amp; Custom Clauses ({clauses.length}/30)
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClauses([...DEFAULT_CLAUSES_EN])}
                  className="text-[#065f46] hover:text-[#047857] underline underline-offset-2 font-medium"
                >
                  Load English defaults
                </button>
                <span className="text-[#dce4e0]">|</span>
                <button
                  type="button"
                  onClick={() => setClauses([...DEFAULT_CLAUSES_BN])}
                  className="text-[#065f46] hover:text-[#047857] underline underline-offset-2 font-medium doc-bangla"
                >
                  বাংলা শর্তাবলি লোড করুন
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {clauses.map((clause, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="w-6 pt-2 text-right font-mono text-[#6a7c76] shrink-0">
                    {idx + 1}.
                  </span>
                  <textarea
                    rows={2}
                    value={clause}
                    onChange={(e) =>
                      setClauses((prev) =>
                        prev.map((item, i) => (i === idx ? e.target.value : item))
                      )
                    }
                    className="flex-1 px-2.5 py-1.5 text-xs border border-[#dce4e0] rounded-md text-[#0f1a17]"
                  />
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveClause(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-[#52635e] hover:text-[#065f46] disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveClause(idx, 1)}
                      disabled={idx === clauses.length - 1}
                      className="p-1 text-[#52635e] hover:text-[#065f46] disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setClauses((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#52635e] hover:text-[#b91c1c]"
                      title="Remove clause"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newClause}
                onChange={(e) => setNewClause(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addClause();
                  }
                }}
                placeholder="Add another custom condition or special clause..."
                className="flex-1 px-3 py-2 text-xs border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <button
                type="button"
                onClick={addClause}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#33413d] bg-[#f8faf9] border border-[#dce4e0] rounded-md hover:bg-[#edf1ef] whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Clause
              </button>
            </div>
          </div>

          <label className="block pt-2 border-t border-[#e8ede9]">
            <span className="font-medium text-[#33413d]">Special Schedule / Internal Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs border border-[#dce4e0] rounded-md text-[#0f1a17]"
            />
          </label>

          </div>
          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-md hover:bg-[#edf1ef] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs font-medium ui-btn-primary rounded-md disabled:opacity-60"
            >
              {saving ? 'Saving Deed...' : isRenewal ? 'Save Renewal Deed' : 'Save Deed Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

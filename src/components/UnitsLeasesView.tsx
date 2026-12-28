import { useMemo, useState, type FormEvent } from 'react';
import { Building2, Camera, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  PropertyRecord,
  UnitRecord,
  UnitStatus,
  UnitType,
  VariableFeeItem,
} from '../types';
import {
  formatBDT,
  getUnitDefaultMarkup,
  getUnitExpectedTotal,
  makeSafeId,
  sumExtraFees,
} from '../lib/format';

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  selectedPropertyId: string;
  selectedMonth: string;
  onSaveProperty: (
    data: Omit<PropertyRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onSaveUnit: (
    data: Omit<UnitRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteUnit: (unit: UnitRecord) => Promise<void>;
  onToggleUnitStatus: (unit: UnitRecord) => Promise<void>;
  onRecordSnapshot: () => Promise<void>;
}

export function UnitsLeasesView({
  properties,
  units,
  selectedPropertyId,
  selectedMonth,
  onSaveProperty,
  onSaveUnit,
  onDeleteUnit,
  onToggleUnitStatus,
  onRecordSnapshot,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'occupied' | 'vacant'>('all');
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitRecord | null>(null);
  const [propModalOpen, setPropModalOpen] = useState(false);
  const [editingProp, setEditingProp] = useState<PropertyRecord | null>(null);

  // Unit form state
  const [uPropId, setUPropId] = useState('');
  const [uSection, setUSection] = useState('1st Floor Commercial');
  const [uType, setUType] = useState<UnitType>('commercial');
  const [uLabel, setULabel] = useState('');
  const [uTenant, setUTenant] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uBiz, setUBiz] = useState('');
  const [uStatus, setUStatus] = useState<UnitStatus>('occupied');
  const [uBaseRent, setUBaseRent] = useState(0);
  const [uOwnerRent, setUOwnerRent] = useState(0);
  const [uUtilityFee, setUUtilityFee] = useState(0);
  const [uExtraFees, setUExtraFees] = useState<VariableFeeItem[]>([]);
  const [uNotice, setUNotice] = useState(3);
  const [uDeedExpiry, setUDeedExpiry] = useState('');
  const [uProposedRent, setUProposedRent] = useState(0);
  const [uAdvReq, setUAdvReq] = useState(0);
  const [uAdvPaid, setUAdvPaid] = useState(0);
  const [uAdvDate, setUAdvDate] = useState('');
  const [uAdvNote, setUAdvNote] = useState('');
  const [uNote, setUNote] = useState('');

  // Property form state
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pOwnerName, setPOwnerName] = useState('');
  const [pOwnerPhone, setPOwnerPhone] = useState('');
  const [pDueDay, setPDueDay] = useState(10);
  const [pWinElec, setPWinElec] = useState(0);
  const [pWinGas, setPWinGas] = useState(0);
  const [pSumElec, setPSumElec] = useState(0);
  const [pSumGas, setPSumGas] = useState(0);

  const scopedUnits = useMemo(
    () =>
      units
        .filter((u) => selectedPropertyId === 'all' || u.propertyId === selectedPropertyId)
        .filter((u) => statusFilter === 'all' || u.status === statusFilter)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [units, selectedPropertyId, statusFilter]
  );

  const summary = useMemo(() => {
    const scope =
      selectedPropertyId === 'all'
        ? units
        : units.filter((u) => u.propertyId === selectedPropertyId);
    const vacant = scope.filter((u) => u.status === 'vacant');
    const occupied = scope.filter((u) => u.status === 'occupied');
    const lostRevenue = vacant.reduce((s, u) => s + getUnitExpectedTotal(u), 0);
    const rate = scope.length > 0 ? (occupied.length / scope.length) * 100 : 0;
    return {
      total: scope.length,
      occupied: occupied.length,
      vacant: vacant.length,
      rate,
      lostRevenue,
    };
  }, [units, selectedPropertyId]);

  function openNewUnit() {
    setEditingUnit(null);
    const fallbackProp =
      selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || '';
    setUPropId(fallbackProp);
    setUSection('1st Floor Commercial');
    setUType('commercial');
    setULabel('');
    setUTenant('');
    setUPhone('');
    setUBiz('');
    setUStatus('occupied');
    setUBaseRent(0);
    setUOwnerRent(0);
    setUUtilityFee(0);
    setUExtraFees([]);
    setUNotice(3);
    setUDeedExpiry('');
    setUProposedRent(0);
    setUAdvReq(0);
    setUAdvPaid(0);
    setUAdvDate('');
    setUAdvNote('');
    setUNote('');
    setUnitModalOpen(true);
  }

  function openEditUnit(u: UnitRecord) {
    setEditingUnit(u);
    setUPropId(u.propertyId);
    setUSection(u.section);
    setUType(u.unitType);
    setULabel(u.unitLabel);
    setUTenant(u.tenantName || '');
    setUPhone(u.tenantPhone || '');
    setUBiz(u.businessName || '');
    setUStatus(u.status);
    setUBaseRent(u.baseRent);
    setUOwnerRent(u.ownerBaseRent);
    setUUtilityFee(u.utilityFee);
    setUExtraFees(u.extraVariableFees || []);
    setUNotice(u.noticePeriodMonths);
    setUDeedExpiry(u.deedExpiryDate || '');
    setUProposedRent(u.proposedNewRent || 0);
    setUAdvReq(u.advanceRequired || 0);
    setUAdvPaid(u.advancePaid || 0);
    setUAdvDate(u.advancePaidDate || '');
    setUAdvNote(u.advanceNote || '');
    setUNote(u.scheduleNote || '');
    setUnitModalOpen(true);
  }

  function openNewProperty() {
    setEditingProp(null);
    setPName('');
    setPCode('');
    setPAddress('');
    setPOwnerName('Property Owner');
    setPOwnerPhone('');
    setPDueDay(10);
    setPWinElec(0);
    setPWinGas(0);
    setPSumElec(0);
    setPSumGas(0);
    setPropModalOpen(true);
  }

  function openEditProperty(p: PropertyRecord) {
    setEditingProp(p);
    setPName(p.name);
    setPCode(p.code);
    setPAddress(p.address || '');
    setPOwnerName(p.ownerName || '');
    setPOwnerPhone(p.ownerPhone || '');
    setPDueDay(p.dueDay);
    setPWinElec(p.winterElectricityBudget || 0);
    setPWinGas(p.winterGasBudget || 0);
    setPSumElec(p.summerElectricityBudget || 0);
    setPSumGas(p.summerGasBudget || 0);
    setPropModalOpen(true);
  }

  async function handleUnitSubmit(e: FormEvent) {
    e.preventDefault();
    if (!uPropId || !uLabel.trim()) return;
    await onSaveUnit(
      {
        propertyId: uPropId,
        section: uSection.trim() || 'General',
        unitType: uType,
        unitLabel: uLabel.trim(),
        tenantName: uTenant.trim(),
        tenantPhone: uPhone.trim(),
        businessName: uBiz.trim(),
        status: uStatus,
        baseRent: Number(uBaseRent) || 0,
        ownerBaseRent: Number(uOwnerRent) || 0,
        utilityFee: Number(uUtilityFee) || 0,
        extraVariableFees: uExtraFees
          .filter((f) => f.label.trim() && Number(f.amount) >= 0)
          .slice(0, 10),
        noticePeriodMonths: Number(uNotice) || 0,
        deedStartDate: editingUnit?.deedStartDate || '',
        deedExpiryDate: uDeedExpiry.trim(),
        proposedNewRent: Number(uProposedRent) || 0,
        advanceRequired: Number(uAdvReq) || 0,
        advancePaid: Number(uAdvPaid) || 0,
        advancePaidDate: uAdvDate.trim(),
        advanceNote: uAdvNote.trim(),
        scheduleNote: uNote.trim(),
        sortOrder: editingUnit?.sortOrder ?? units.length + 1,
      },
      editingUnit?.id
    );
    setUnitModalOpen(false);
  }

  async function handlePropertySubmit(e: FormEvent) {
    e.preventDefault();
    if (!pName.trim() || !pCode.trim()) return;
    await onSaveProperty(
      {
        name: pName.trim(),
        code: pCode.trim().toUpperCase(),
        address: pAddress.trim(),
        ownerName: pOwnerName.trim(),
        ownerPhone: pOwnerPhone.trim(),
        dueDay: Number(pDueDay) || 10,
        winterElectricityBudget: Number(pWinElec) || 0,
        winterGasBudget: Number(pWinGas) || 0,
        summerElectricityBudget: Number(pSumElec) || 0,
        summerGasBudget: Number(pSumGas) || 0,
        defaultResidentialNoticeMonths: 1,
        defaultCommercialNoticeMonths: 3,
        notes: editingProp?.notes || '',
      },
      editingProp?.id
    );
    setPropModalOpen(false);
  }

  function addVariableFeeRow() {
    if (uExtraFees.length >= 10) return;
    setUExtraFees((prev) => [...prev, { id: makeSafeId('fee'), label: '', amount: 0 }]);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Occupancy Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">Total Units / Shops</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-[#0f1a17] mt-1.5">
            {summary.total}
          </p>
        </div>
        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">Occupancy Rate</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-[#065f46] mt-1.5">
            {summary.rate.toFixed(1)}%
          </p>
          <p className="text-xs text-[#6a7c76] mt-1">{summary.occupied} occupied · {summary.vacant} vacant</p>
        </div>
        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">Potential Lost Revenue</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-[#b91c1c] mt-1.5">
            {formatBDT(summary.lostRevenue)}
          </p>
          <p className="text-xs text-[#6a7c76] mt-1">Per month from vacant units</p>
        </div>
        <div className="ui-card p-5 flex flex-col justify-between">
          <p className="text-xs font-medium text-[#52635e]">Occupancy History ({selectedMonth})</p>
          <button
            type="button"
            onClick={onRecordSnapshot}
            className="mt-2.5 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#065f46] bg-[#ecfdf5] border border-[#a7f3d0] hover:bg-[#d1fae5] rounded-lg transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            Save Monthly Snapshot
          </button>
        </div>
      </section>

      {/* Expandable Properties Strip */}
      <section className="ui-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#0f1a17]">Portfolio Properties</h3>
            <p className="text-xs text-[#6a7c76]">Expand anytime by adding new markets or residential buildings.</p>
          </div>
          <button
            type="button"
            onClick={openNewProperty}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#0f1a17] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-[#065f46]" />
            Add Property
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {properties.map((p) => {
            const pUnits = units.filter((u) => u.propertyId === p.id);
            const pGross = pUnits.reduce((s, u) => s + getUnitExpectedTotal(u), 0);
            const pVacant = pUnits.filter((u) => u.status === 'vacant').length;
            return (
              <div key={p.id} className="bg-[#f8faf9] border border-[#dce4e0] rounded-xl p-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0f1a17]">{p.name}</p>
                  <p className="text-xs text-[#6a7c76] mt-0.5">
                    {p.code} · Due {p.dueDay}th · {pUnits.length} units ({pVacant} vacant)
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#33413d] font-medium mt-2">
                    Monthly Potential: {formatBDT(pGross)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEditProperty(p)}
                  aria-label={`Edit ${p.name}`}
                  className="p-1.5 text-[#6a7c76] hover:text-[#065f46] hover:bg-[#ecfdf5] rounded-lg transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Units & Lease Roll Table */}
      <section className="ui-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e8ede9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
            {(['all', 'occupied', 'vacant'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                    : 'text-[#52635e] hover:text-[#0f1a17]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={openNewUnit}
            className="ui-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Unit / Shop
          </button>
        </div>

        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-[#edf1ef]">
          {scopedUnits.map((u) => {
            const prop = properties.find((p) => p.id === u.propertyId);
            const feesTotal = (u.utilityFee || 0) + sumExtraFees(u);
            const markup = getUnitDefaultMarkup(u);
            return (
              <div key={u.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0f1a17] truncate">{u.unitLabel}</div>
                    <div className="text-xs text-[#6a7c76]">
                      {prop?.code || ''} · {u.section}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleUnitStatus(u)}
                    className={`shrink-0 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                      u.status === 'occupied'
                        ? 'text-[#065f46] bg-[#ecfdf5] border-[#a7f3d0]'
                        : 'text-[#b91c1c] bg-red-50 border-red-200'
                    }`}
                  >
                    {u.status === 'occupied' ? 'Occupied' : 'Vacant'}
                  </button>
                </div>

                <div className="text-xs">
                  <div className="font-medium text-[#0f1a17]">
                    {u.status === 'vacant' ? '— Vacant —' : u.tenantName || 'Unnamed'}
                  </div>
                  <div className="text-[#6a7c76]">
                    {u.businessName || ''}
                    {u.businessName && u.tenantPhone ? ' · ' : ''}
                    {u.tenantPhone || (!u.businessName ? 'No phone set' : '')}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-[#f8faf9] border border-[#dce4e0] rounded-lg p-2.5 text-xs">
                  <div>
                    <div className="text-[#6a7c76]">Base Rent</div>
                    <div className="font-mono tabular-nums font-medium text-[#0f1a17]">{formatBDT(u.baseRent)}</div>
                  </div>
                  <div>
                    <div className="text-[#6a7c76]">Owner Rent</div>
                    <div className="font-mono tabular-nums text-[#33413d]">{formatBDT(u.ownerBaseRent)}</div>
                  </div>
                  <div>
                    <div className="text-[#6a7c76]">Markup</div>
                    <div className="font-mono tabular-nums font-medium text-[#1d4ed8]">{formatBDT(markup)}</div>
                  </div>
                  <div>
                    <div className="text-[#6a7c76]">Total (+ {formatBDT(feesTotal)} fees)</div>
                    <div className="font-mono tabular-nums font-semibold text-[#0f1a17]">{formatBDT(getUnitExpectedTotal(u))}</div>
                  </div>
                </div>

                <div className="text-xs text-[#52635e] space-y-0.5">
                  <div>
                    {u.noticePeriodMonths} mo notice
                    {u.deedExpiryDate ? ` · Deed exp ${u.deedExpiryDate.slice(0, 7)}` : ''}
                  </div>
                  {((u.advancePaid || 0) > 0 || (u.advanceRequired || 0) > 0) && (
                    <div className="font-mono text-[11px] text-[#065f46]">
                      Adv: {formatBDT(u.advancePaid || 0)}
                      {(u.advanceRequired || 0) > 0 ? ` / ${formatBDT(u.advanceRequired || 0)}` : ' paid'}
                      {u.advancePaidDate ? ` · ${u.advancePaidDate}` : ''}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditUnit(u)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteUnit(u)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-[#b91c1c] bg-white border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
          {scopedUnits.length === 0 && (
            <div className="p-6 text-center text-xs text-[#6a7c76]">
              No units match your current filter.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                <th className="text-left px-5 py-2.5">Unit / Section</th>
                <th className="text-left px-3 py-2.5">Tenant / Phone</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-right px-3 py-2.5">Base Rent</th>
                <th className="text-right px-3 py-2.5">Owner Rent</th>
                <th className="text-right px-3 py-2.5">Markup</th>
                <th className="text-right px-3 py-2.5">Fees / Util</th>
                <th className="text-right px-3 py-2.5">Total</th>
                <th className="text-left px-3 py-2.5">Notice / Deed</th>
                <th className="text-right px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ef]">
              {scopedUnits.map((u) => {
                const prop = properties.find((p) => p.id === u.propertyId);
                const feesTotal = (u.utilityFee || 0) + sumExtraFees(u);
                const markup = getUnitDefaultMarkup(u);
                return (
                  <tr key={u.id} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3">
                      <div className="font-medium text-[#0f1a17]">{u.unitLabel}</div>
                      <div className="text-xs text-[#6a7c76]">
                        {prop?.code || ''} · {u.section}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[#0f1a17]">{u.status === 'vacant' ? '— Vacant —' : u.tenantName || 'Unnamed'}</div>
                      <div className="text-xs text-[#6a7c76]">
                        {u.businessName || ''}
                        {u.businessName && u.tenantPhone ? ' · ' : ''}
                        {u.tenantPhone || (!u.businessName ? 'No phone set' : '')}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleUnitStatus(u)}
                        className={`font-semibold underline underline-offset-2 ${
                          u.status === 'occupied' ? 'text-[#065f46]' : 'text-[#b91c1c]'
                        }`}
                      >
                        {u.status === 'occupied' ? 'Occupied' : 'Vacant'}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#0f1a17]">
                      {formatBDT(u.baseRent)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#52635e]">
                      {formatBDT(u.ownerBaseRent)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#1d4ed8] font-medium">
                      {formatBDT(markup)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#33413d]">
                      {formatBDT(feesTotal)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#0f1a17]">
                      {formatBDT(getUnitExpectedTotal(u))}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#52635e] whitespace-nowrap">
                      <div>
                        {u.noticePeriodMonths} mo notice
                        {u.deedExpiryDate ? ` · Exp ${u.deedExpiryDate.slice(0, 7)}` : ''}
                      </div>
                      {((u.advancePaid || 0) > 0 || (u.advanceRequired || 0) > 0) && (
                        <div className="font-mono text-[11px] text-[#065f46] mt-0.5">
                          Adv: {formatBDT(u.advancePaid || 0)}
                          {(u.advanceRequired || 0) > 0 ? ` / ${formatBDT(u.advanceRequired || 0)}` : ' paid'}
                          {u.advancePaidDate ? ` · ${u.advancePaidDate}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUnit(u)}
                          title="Edit unit"
                          className="p-1.5 text-[#52635e] hover:text-[#065f46] hover:bg-[#ecfdf5] rounded-md transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUnit(u)}
                          title="Delete unit"
                          className="p-1.5 text-[#52635e] hover:text-[#b91c1c] hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Unit Editor Modal */}
      {unitModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-2xl animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">
                {editingUnit ? `Edit ${editingUnit.unitLabel}` : 'Add Unit / Shop'}
              </h2>
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close unit editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUnitSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Property</span>
                  <select
                    value={uPropId}
                    onChange={(e) => setUPropId(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Section / Floor</span>
                  <input
                    type="text"
                    value={uSection}
                    onChange={(e) => setUSection(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Unit / Shop Label</span>
                  <input
                    type="text"
                    value={uLabel}
                    onChange={(e) => setULabel(e.target.value)}
                    placeholder="e.g., Shop 19 or Unit 9"
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Type &amp; Occupancy</span>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <select
                      value={uType}
                      onChange={(e) => setUType(e.target.value as UnitType)}
                      className="px-2 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                    >
                      <option value="commercial">Commercial</option>
                      <option value="residential">Residential</option>
                    </select>
                    <select
                      value={uStatus}
                      onChange={(e) => setUStatus(e.target.value as UnitStatus)}
                      className="px-2 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                    >
                      <option value="occupied">Occupied</option>
                      <option value="vacant">Vacant</option>
                    </select>
                  </div>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Tenant Name</span>
                  <input
                    type="text"
                    value={uTenant}
                    onChange={(e) => setUTenant(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Tenant Phone (for SMS)</span>
                  <input
                    type="text"
                    value={uPhone}
                    onChange={(e) => setUPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#33413d]">Business Name (Optional)</span>
                  <input
                    type="text"
                    value={uBiz}
                    onChange={(e) => setUBiz(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#e8ede9]">
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Tenant Base Rent (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uBaseRent}
                    onChange={(e) => setUBaseRent(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Owner Agreed Rent (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uOwnerRent}
                    onChange={(e) => setUOwnerRent(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                  <span className="text-[11px] text-[#1d4ed8] font-mono">
                    Default markup: {formatBDT(uBaseRent - uOwnerRent)}
                  </span>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Fixed Utility / Elec (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uUtilityFee}
                    onChange={(e) => setUUtilityFee(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>

              {/* Variable Fees per Unit */}
              <div className="pt-3 border-t border-[#e8ede9] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0f1a17]">Extra Variable Fees (per unit)</span>
                  <button
                    type="button"
                    onClick={addVariableFeeRow}
                    className="text-xs font-semibold text-[#065f46] hover:underline"
                  >
                    + Add Fee Line
                  </button>
                </div>
                {uExtraFees.map((fee, idx) => (
                  <div key={fee.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={fee.label}
                      onChange={(e) =>
                        setUExtraFees((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                        )
                      }
                      placeholder="e.g., Water, Guard Fee, Cleaning"
                      className="flex-1 px-3 py-1.5 text-xs border border-[#dce4e0] rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      value={fee.amount}
                      onChange={(e) =>
                        setUExtraFees((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-28 px-3 py-1.5 text-xs font-mono border border-[#dce4e0] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setUExtraFees((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#6a7c76] hover:text-[#b91c1c]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Lease & Deed Terms */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#e8ede9]">
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Leave Notice (Months)</span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={uNotice}
                    onChange={(e) => setUNotice(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Deed Expiry Date</span>
                  <input
                    type="date"
                    value={uDeedExpiry}
                    onChange={(e) => setUDeedExpiry(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Proposed New Rent (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uProposedRent}
                    onChange={(e) => setUProposedRent(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Advance Required (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uAdvReq}
                    onChange={(e) => setUAdvReq(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Advance Paid (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={uAdvPaid}
                    onChange={(e) => setUAdvPaid(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <div className="flex flex-col justify-end">
                  <span className="text-xs text-[#6a7c76]">Advance Balance Due</span>
                  <p className="mt-1 px-3 py-2 bg-[#f8faf9] border border-[#dce4e0] rounded-lg text-sm font-mono font-semibold text-[#0f1a17]">
                    {formatBDT(Math.max(uAdvReq - uAdvPaid, 0))}
                  </p>
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Advance Paid Date</span>
                  <input
                    type="date"
                    value={uAdvDate}
                    onChange={(e) => setUAdvDate(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#33413d]">Advance Deposit Note / Receipt Ref</span>
                  <input
                    type="text"
                    value={uAdvNote}
                    onChange={(e) => setUAdvNote(e.target.value)}
                    placeholder="e.g., Paid in cash / bank cheque ref, refundable on exit"
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>

              <div className="block">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#33413d]">Special Schedule / Agreement Note</span>
                  {uNote.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setUNote('')}
                      className="text-xs font-medium text-[#b91c1c] hover:underline whitespace-nowrap"
                    >
                      Clear Note
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={uNote}
                  onChange={(e) => setUNote(e.target.value)}
                  placeholder="Optional custom payment note or lease remark..."
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#dce4e0] rounded-lg"
                />
              </div>

              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setUnitModalOpen(false)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg"
                >
                  {editingUnit ? 'Save Unit' : 'Create Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Property Modal */}
      {propModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-lg animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">
                {editingProp ? `Edit ${editingProp.name}` : 'Add New Property'}
              </h2>
              <button
                type="button"
                onClick={() => setPropModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close property editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePropertySubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#33413d]">Property Name</span>
                  <input
                    type="text"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Code</span>
                  <input
                    type="text"
                    value={pCode}
                    onChange={(e) => setPCode(e.target.value)}
                    placeholder="RPM"
                    required
                    className="mt-1 w-full px-3 py-2 text-sm font-mono uppercase border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className="text-xs font-medium text-[#33413d]">Address</span>
                  <input
                    type="text"
                    value={pAddress}
                    onChange={(e) => setPAddress(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Owner Name</span>
                  <input
                    type="text"
                    value={pOwnerName}
                    onChange={(e) => setPOwnerName(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Owner Phone</span>
                  <input
                    type="text"
                    value={pOwnerPhone}
                    onChange={(e) => setPOwnerPhone(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Due Day</span>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={pDueDay}
                    onChange={(e) => setPDueDay(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#e8ede9]">
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Winter Elec Budget (৳)</span>
                  <input type="number" min={0} value={pWinElec} onChange={(e) => setPWinElec(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Winter Gas Budget (৳)</span>
                  <input type="number" min={0} value={pWinGas} onChange={(e) => setPWinGas(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Summer Elec Budget (৳)</span>
                  <input type="number" min={0} value={pSumElec} onChange={(e) => setPSumElec(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Summer Gas Budget (৳)</span>
                  <input type="number" min={0} value={pSumGas} onChange={(e) => setPSumGas(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
              </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setPropModalOpen(false)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg"
                >
                  {editingProp ? 'Save Property' : 'Create Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

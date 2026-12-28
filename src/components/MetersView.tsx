import { useMemo, useState, type FormEvent } from 'react';
import { Flame, Pencil, Plus, Trash2, X, Zap } from 'lucide-react';
import type {
  MeterRechargeRecord,
  MeterRecord,
  PropertyRecord,
  UnitRecord,
  UtilityType,
} from '../types';
import { formatBDT, formatShortDate, getTodayISO } from '../lib/format';

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  meters: MeterRecord[];
  recharges: MeterRechargeRecord[];
  selectedPropertyId: string;
  onSaveMeter: (
    data: Omit<MeterRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteMeter: (meter: MeterRecord) => Promise<void>;
  onRechargeMeter: (meter: MeterRecord, amount: number, date: string, tokenRef: string, notes: string) => Promise<void>;
}

export function MetersView({
  properties,
  units,
  meters,
  recharges,
  selectedPropertyId,
  onSaveMeter,
  onDeleteMeter,
  onRechargeMeter,
}: Props) {
  const [utilityFilter, setUtilityFilter] = useState<UtilityType>('electricity');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMeter, setEditingMeter] = useState<MeterRecord | null>(null);
  const [rechargeMeter, setRechargeMeter] = useState<MeterRecord | null>(null);

  // Meter form state
  const [mPropId, setMPropId] = useState('');
  const [mType, setMType] = useState<UtilityType>('electricity');
  const [mGroup, setMGroup] = useState('House at the Back');
  const [mLabel, setMLabel] = useState('');
  const [mNumber, setMNumber] = useState('');
  const [mProvider, setMProvider] = useState('Prepaid Electric');
  const [mBalance, setMBalance] = useState(0);
  const [mThreshold, setMThreshold] = useState(1000);
  const [mConnectedIds, setMConnectedIds] = useState<string[]>([]);
  const [mNotes, setMNotes] = useState('');

  // Recharge form state
  const [rAmount, setRAmount] = useState(1000);
  const [rDate, setRDate] = useState(getTodayISO());
  const [rToken, setRToken] = useState('');
  const [rNotes, setRNotes] = useState('');

  const scopedMeters = useMemo(
    () =>
      meters
        .filter((m) => selectedPropertyId === 'all' || m.propertyId === selectedPropertyId)
        .filter((m) => m.utilityType === utilityFilter)
        .sort((a, b) => a.groupLabel.localeCompare(b.groupLabel) || a.meterLabel.localeCompare(b.meterLabel)),
    [meters, selectedPropertyId, utilityFilter]
  );

  const scopedUnits = useMemo(
    () =>
      units
        .filter((u) => selectedPropertyId === 'all' || u.propertyId === selectedPropertyId)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [units, selectedPropertyId]
  );

  const unmappedUnits = useMemo(() => {
    const mappedSet = new Set<string>();
    scopedMeters.forEach((m) => m.connectedUnitIds.forEach((id) => mappedSet.add(id)));
    return scopedUnits.filter((u) => !mappedSet.has(u.id));
  }, [scopedMeters, scopedUnits]);

  const recentRecharges = useMemo(() => {
    const meterIds = new Set(scopedMeters.map((m) => m.id));
    return recharges
      .filter((r) => meterIds.has(r.meterId))
      .sort((a, b) => b.rechargeDate.localeCompare(a.rechargeDate))
      .slice(0, 12);
  }, [recharges, scopedMeters]);

  function openNewMeter() {
    setEditingMeter(null);
    const defaultProp =
      selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || '';
    setMPropId(defaultProp);
    setMType(utilityFilter);
    setMGroup('House at the Back');
    setMLabel('');
    setMNumber('');
    setMProvider(utilityFilter === 'electricity' ? 'Prepaid Electric' : 'Prepaid Gas');
    setMBalance(0);
    setMThreshold(1000);
    setMConnectedIds([]);
    setMNotes('');
    setModalOpen(true);
  }

  function openEditMeter(m: MeterRecord) {
    setEditingMeter(m);
    setMPropId(m.propertyId);
    setMType(m.utilityType);
    setMGroup(m.groupLabel);
    setMLabel(m.meterLabel);
    setMNumber(m.meterNumber || '');
    setMProvider(m.provider || '');
    setMBalance(m.currentBalance);
    setMThreshold(m.lowBalanceThreshold);
    setMConnectedIds(m.connectedUnitIds || []);
    setMNotes(m.notes || '');
    setModalOpen(true);
  }

  function toggleConnectedUnit(id: string) {
    setMConnectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!mPropId || !mLabel.trim()) return;
    await onSaveMeter(
      {
        propertyId: mPropId,
        utilityType: mType,
        groupLabel: mGroup.trim() || 'General',
        meterLabel: mLabel.trim(),
        meterNumber: mNumber.trim(),
        provider: mProvider.trim(),
        currentBalance: Number(mBalance) || 0,
        lowBalanceThreshold: Number(mThreshold) || 0,
        connectedUnitIds: mConnectedIds.slice(0, 50),
        notes: mNotes.trim(),
      },
      editingMeter?.id
    );
    setModalOpen(false);
  }

  async function handleRechargeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rechargeMeter || rAmount <= 0) return;
    await onRechargeMeter(rechargeMeter, Number(rAmount), rDate, rToken.trim(), rNotes.trim());
    setRechargeMeter(null);
    setRToken('');
    setRNotes('');
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Toolbar */}
      <div className="ui-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
          <button
            type="button"
            onClick={() => setUtilityFilter('electricity')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              utilityFilter === 'electricity'
                ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                : 'text-[#52635e] hover:text-[#0f1a17]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Electricity Meters
          </button>
          <button
            type="button"
            onClick={() => setUtilityFilter('gas')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              utilityFilter === 'gas'
                ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                : 'text-[#52635e] hover:text-[#0f1a17]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Gas Meters
          </button>
        </div>
        <button
          type="button"
          onClick={openNewMeter}
          className="ui-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs rounded-lg whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add {utilityFilter === 'electricity' ? 'Electricity' : 'Gas'} Meter
        </button>
      </div>

      {/* Unmapped Units Notice */}
      {unmappedUnits.length > 0 && (
        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950">
          <strong>{unmappedUnits.length} unit(s)</strong> not mapped to any prepaid {utilityFilter} meter yet:{' '}
          {unmappedUnits.slice(0, 8).map((u) => u.unitLabel).join(', ')}
          {unmappedUnits.length > 8 ? ` +${unmappedUnits.length - 8} more` : ''}.
        </div>
      )}

      {/* Meter Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {scopedMeters.map((m) => {
          const prop = properties.find((p) => p.id === m.propertyId);
          const connected = units.filter((u) => m.connectedUnitIds.includes(u.id));
          const isLow = m.currentBalance <= m.lowBalanceThreshold;
          const isApproaching =
            !isLow && m.lowBalanceThreshold > 0 && m.currentBalance <= m.lowBalanceThreshold * 1.6;
          const healthCap = Math.max(m.lowBalanceThreshold * 3, m.currentBalance, 1);
          const healthPct = Math.max(Math.min((m.currentBalance / healthCap) * 100, 100), 4);
          return (
            <div key={m.id} className="ui-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#6a7c76]">
                      {prop?.code || ''} · {m.groupLabel}
                    </p>
                    <h3 className="font-display text-sm font-semibold text-[#0f1a17] mt-0.5">{m.meterLabel}</h3>
                    <p className="text-xs font-mono text-[#6a7c76] mt-0.5">
                      {m.meterNumber ? `Meter #${m.meterNumber}` : 'Meter number not added yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditMeter(m)}
                      title="Edit meter & unit mapping"
                      className="p-1.5 text-[#6a7c76] hover:text-[#065f46] hover:bg-[#ecfdf5] rounded-md transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMeter(m)}
                      title="Delete meter"
                      className="p-1.5 text-[#6a7c76] hover:text-[#b91c1c] hover:bg-red-50 rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#e8ede9] space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-[#52635e]">Current Balance</span>
                    <span
                      className={`font-mono tabular-nums text-lg font-semibold ${
                        isLow ? 'text-[#b91c1c]' : isApproaching ? 'text-[#b45309]' : 'text-[#065f46]'
                      }`}
                    >
                      {formatBDT(m.currentBalance)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#e8ede9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isLow ? 'bg-[#b91c1c]' : isApproaching ? 'bg-[#b45309]' : 'bg-[#065f46]'
                      }`}
                      style={{ width: `${healthPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[#6a7c76] text-right">
                    {isLow
                      ? 'Low balance alert'
                      : isApproaching
                        ? 'Approaching threshold'
                        : 'Balance healthy'}{' '}
                    · Threshold {formatBDT(m.lowBalanceThreshold)}
                  </p>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-medium text-[#33413d] mb-1.5">
                    Connected Units ({connected.length})
                  </p>
                  {connected.length === 0 ? (
                    <p className="text-xs text-[#6a7c76]">No units assigned. Click edit to map units.</p>
                  ) : (
                    <p className="text-xs text-[#52635e] leading-relaxed">
                      {connected.map((u) => `${u.unitLabel} (${u.tenantName || 'Vacant'})`).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#e8ede9]">
                <button
                  type="button"
                  onClick={() => {
                    setRechargeMeter(m);
                    setRAmount(1000);
                    setRDate(getTodayISO());
                  }}
                  className="ui-btn-primary flex-1 min-h-[38px] px-3 py-2 text-xs rounded-lg"
                >
                  Log Recharge
                </button>
                <button
                  type="button"
                  onClick={() => openEditMeter(m)}
                  className="flex-1 min-h-[38px] px-3 py-2 text-xs font-medium text-[#33413d] bg-[#f8faf9] border border-[#dce4e0] rounded-lg hover:bg-[#edf1ef] transition-colors"
                >
                  Map Units
                </button>
              </div>
            </div>
          );
        })}
        {scopedMeters.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 ui-card p-10 text-center text-sm text-[#6a7c76]">
            No {utilityFilter} prepaid meters configured yet. Click &ldquo;Add Meter&rdquo; to create one.
          </div>
        )}
      </div>

      {/* Recharge History Table */}
      <section className="ui-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e8ede9]">
          <h3 className="font-display text-sm font-semibold text-[#0f1a17]">
            Recent {utilityFilter === 'electricity' ? 'Electricity' : 'Gas'} Recharge History
          </h3>
        </div>
        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-[#edf1ef]">
          {recentRecharges.map((r) => {
            const meter = meters.find((m) => m.id === r.meterId);
            return (
              <div key={r.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-sm text-[#0f1a17] truncate">
                    {meter?.meterLabel || r.meterId}
                  </div>
                  <div className="text-xs text-[#6a7c76]">{formatShortDate(r.rechargeDate)}</div>
                  {(r.tokenRef || r.notes) && (
                    <div className="font-mono text-xs text-[#52635e] break-all">
                      {r.tokenRef || r.notes}
                    </div>
                  )}
                </div>
                <div className="font-mono tabular-nums font-semibold text-sm text-[#065f46] shrink-0">
                  {formatBDT(r.amount)}
                </div>
              </div>
            );
          })}
          {recentRecharges.length === 0 && (
            <div className="px-5 py-6 text-center text-xs text-[#6a7c76]">
              No meter recharges logged yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                <th className="text-left px-5 py-2.5">Date</th>
                <th className="text-left px-3 py-2.5">Meter</th>
                <th className="text-left px-3 py-2.5">Token / Ref</th>
                <th className="text-right px-5 py-2.5">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ef]">
              {recentRecharges.map((r) => {
                const meter = meters.find((m) => m.id === r.meterId);
                return (
                  <tr key={r.id} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3 text-xs text-[#52635e]">{formatShortDate(r.rechargeDate)}</td>
                    <td className="px-3 py-3 font-medium text-[#0f1a17]">{meter?.meterLabel || r.meterId}</td>
                    <td className="px-3 py-3 font-mono text-xs text-[#52635e]">{r.tokenRef || r.notes || '—'}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold text-[#065f46]">
                      {formatBDT(r.amount)}
                    </td>
                  </tr>
                );
              })}
              {recentRecharges.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-6 text-center text-xs text-[#6a7c76]">
                    No meter recharges logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Meter Editor & Unit Mapping Modal */}
      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-2xl animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">
                {editingMeter ? `Edit ${editingMeter.meterLabel}` : 'Add Prepaid Meter'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close meter editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Property</span>
                  <select value={mPropId} onChange={(e) => setMPropId(e.target.value)} required className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white">
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Utility Type</span>
                  <select value={mType} onChange={(e) => setMType(e.target.value as UtilityType)} className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white">
                    <option value="electricity">Electricity (Prepaid)</option>
                    <option value="gas">Gas (Prepaid)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Meter Label</span>
                  <input type="text" value={mLabel} onChange={(e) => setMLabel(e.target.value)} placeholder="e.g., Shop Elec Meter 4" required className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Section Group</span>
                  <input type="text" value={mGroup} onChange={(e) => setMGroup(e.target.value)} placeholder="House at the Back / Market Shops" required className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Physical Meter Number</span>
                  <input type="text" value={mNumber} onChange={(e) => setMNumber(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Provider</span>
                  <input type="text" value={mProvider} onChange={(e) => setMProvider(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Current Balance (৳)</span>
                  <input type="number" value={mBalance} onChange={(e) => setMBalance(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Low Balance Alert (৳)</span>
                  <input type="number" min={0} value={mThreshold} onChange={(e) => setMThreshold(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
                </label>
              </div>

              <div className="pt-3 border-t border-[#e8ede9]">
                <span className="text-xs font-semibold text-[#0f1a17] block mb-2">
                  Connected Units &amp; Shops ({mConnectedIds.length} selected)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2.5 bg-[#f8faf9] border border-[#dce4e0] rounded-xl">
                  {units
                    .filter((u) => u.propertyId === mPropId)
                    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                    .map((u) => {
                      const checked = mConnectedIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-[#ecfdf5] border-[#065f46] text-[#065f46]' : 'bg-white border-[#dce4e0] text-[#52635e]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleConnectedUnit(u.id)}
                            className="mt-0.5 accent-[#065f46]"
                          />
                          <div>
                            <div className="font-medium text-[#0f1a17]">{u.unitLabel}</div>
                            <div className="text-[11px] text-[#6a7c76]">{u.tenantName || 'Vacant'}</div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg"
                >
                  Save Meter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recharge Modal */}
      {rechargeMeter && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-md animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">
                Recharge {rechargeMeter.meterLabel}
              </h2>
              <button
                type="button"
                onClick={() => setRechargeMeter(null)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close recharge modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRechargeSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Recharge Amount (৳)</span>
                <input type="number" min={1} value={rAmount} onChange={(e) => setRAmount(Number(e.target.value))} required className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Date</span>
                <input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} required className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Prepaid Token / Reference</span>
                <input type="text" value={rToken} onChange={(e) => setRToken(e.target.value)} placeholder="Optional token or receipt ref" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Notes</span>
                <input type="text" value={rNotes} onChange={(e) => setRNotes(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg" />
              </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setRechargeMeter(null)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg"
                >
                  Save Recharge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

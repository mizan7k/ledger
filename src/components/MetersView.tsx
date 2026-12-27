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
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setUtilityFilter('electricity')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              utilityFilter === 'electricity' ? 'bg-white text-slate-900' : 'text-slate-600'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Electricity Meters
          </button>
          <button
            type="button"
            onClick={() => setUtilityFilter('gas')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              utilityFilter === 'gas' ? 'bg-white text-slate-900' : 'text-slate-600'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Gas Meters
          </button>
        </div>
        <button
          type="button"
          onClick={openNewMeter}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add {utilityFilter === 'electricity' ? 'Electricity' : 'Gas'} Meter
        </button>
      </div>

      {/* Unmapped Units Notice */}
      {unmappedUnits.length > 0 && (
        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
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
          return (
            <div key={m.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      {prop?.code || ''} · {m.groupLabel}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{m.meterLabel}</h3>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      {m.meterNumber ? `Meter #${m.meterNumber}` : 'Meter number not added yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditMeter(m)}
                      title="Edit meter & unit mapping"
                      className="p-1 text-slate-400 hover:text-blue-700"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMeter(m)}
                      title="Delete meter"
                      className="p-1 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-baseline justify-between">
                  <span className="text-xs text-slate-500">Current Balance</span>
                  <span
                    className={`font-mono tabular-nums text-lg font-semibold ${
                      isLow ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatBDT(m.currentBalance)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 text-right mt-0.5">
                  {isLow ? 'Low balance alert' : 'Balance healthy'} · Threshold {formatBDT(m.lowBalanceThreshold)}
                </p>

                <div className="mt-4">
                  <p className="text-xs font-medium text-slate-700 mb-1.5">
                    Connected Units ({connected.length})
                  </p>
                  {connected.length === 0 ? (
                    <p className="text-xs text-slate-400">No units assigned. Click edit to map units.</p>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {connected.map((u) => `${u.unitLabel} (${u.tenantName || 'Vacant'})`).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setRechargeMeter(m);
                    setRAmount(1000);
                    setRDate(getTodayISO());
                  }}
                  className="flex-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Log Recharge
                </button>
                <button
                  type="button"
                  onClick={() => openEditMeter(m)}
                  className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                >
                  Map Units
                </button>
              </div>
            </div>
          );
        })}
        {scopedMeters.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
            No {utilityFilter} prepaid meters configured yet. Click &ldquo;Add Meter&rdquo; to create one.
          </div>
        )}
      </div>

      {/* Recharge History Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Recent {utilityFilter === 'electricity' ? 'Electricity' : 'Gas'} Recharge History
          </h3>
        </div>
        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {recentRecharges.map((r) => {
            const meter = meters.find((m) => m.id === r.meterId);
            return (
              <div key={r.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-sm text-slate-900 truncate">
                    {meter?.meterLabel || r.meterId}
                  </div>
                  <div className="text-xs text-slate-500">{formatShortDate(r.rechargeDate)}</div>
                  {(r.tokenRef || r.notes) && (
                    <div className="font-mono text-xs text-slate-600 break-all">
                      {r.tokenRef || r.notes}
                    </div>
                  )}
                </div>
                <div className="font-mono tabular-nums font-semibold text-sm text-slate-900 shrink-0">
                  {formatBDT(r.amount)}
                </div>
              </div>
            );
          })}
          {recentRecharges.length === 0 && (
            <div className="px-5 py-6 text-center text-xs text-slate-500">
              No meter recharges logged yet.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="text-left px-5 py-2.5">Date</th>
                <th className="text-left px-3 py-2.5">Meter</th>
                <th className="text-left px-3 py-2.5">Token / Ref</th>
                <th className="text-right px-5 py-2.5">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentRecharges.map((r) => {
                const meter = meters.find((m) => m.id === r.meterId);
                return (
                  <tr key={r.id}>
                    <td className="px-5 py-2.5 text-xs text-slate-600">{formatShortDate(r.rechargeDate)}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{meter?.meterLabel || r.meterId}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{r.tokenRef || r.notes || '—'}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatBDT(r.amount)}
                    </td>
                  </tr>
                );
              })}
              {recentRecharges.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-6 text-center text-xs text-slate-500">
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
          <div className="modal-panel sm:max-w-2xl">
            <div className="modal-header">
              <h2 className="text-base font-semibold text-slate-900">
                {editingMeter ? `Edit ${editingMeter.meterLabel}` : 'Add Prepaid Meter'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close meter editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Property</span>
                  <select value={mPropId} onChange={(e) => setMPropId(e.target.value)} required className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white">
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Utility Type</span>
                  <select value={mType} onChange={(e) => setMType(e.target.value as UtilityType)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white">
                    <option value="electricity">Electricity (Prepaid)</option>
                    <option value="gas">Gas (Prepaid)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Meter Label</span>
                  <input type="text" value={mLabel} onChange={(e) => setMLabel(e.target.value)} placeholder="e.g., Shop Elec Meter 4" required className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Section Group</span>
                  <input type="text" value={mGroup} onChange={(e) => setMGroup(e.target.value)} placeholder="House at the Back / Market Shops" required className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Physical Meter Number</span>
                  <input type="text" value={mNumber} onChange={(e) => setMNumber(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Provider</span>
                  <input type="text" value={mProvider} onChange={(e) => setMProvider(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Current Balance (৳)</span>
                  <input type="number" value={mBalance} onChange={(e) => setMBalance(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Low Balance Alert (৳)</span>
                  <input type="number" min={0} value={mThreshold} onChange={(e) => setMThreshold(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md" />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-800 block mb-2">
                  Connected Units & Shops ({mConnectedIds.length} selected)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-md">
                  {units
                    .filter((u) => u.propertyId === mPropId)
                    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                    .map((u) => {
                      const checked = mConnectedIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-start gap-2 p-2 rounded border text-xs cursor-pointer ${
                            checked ? 'bg-white border-slate-900 text-slate-900' : 'bg-white/60 border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleConnectedUnit(u.id)}
                            className="mt-0.5 accent-slate-900"
                          />
                          <div>
                            <div className="font-medium">{u.unitLabel}</div>
                            <div className="text-[11px] text-slate-500">{u.tenantName || 'Vacant'}</div>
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
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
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
          <div className="modal-panel sm:max-w-md">
            <div className="modal-header">
              <h2 className="text-base font-semibold text-slate-900">
                Recharge {rechargeMeter.meterLabel}
              </h2>
              <button
                type="button"
                onClick={() => setRechargeMeter(null)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close recharge modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRechargeSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Recharge Amount (৳)</span>
                <input type="number" min={1} value={rAmount} onChange={(e) => setRAmount(Number(e.target.value))} required className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Date</span>
                <input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} required className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Prepaid Token / Reference</span>
                <input type="text" value={rToken} onChange={(e) => setRToken(e.target.value)} placeholder="Optional token or receipt ref" className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Notes</span>
                <input type="text" value={rNotes} onChange={(e) => setRNotes(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md" />
              </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setRechargeMeter(null)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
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

import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';
import { ArrowRight, AlertCircle } from 'lucide-react';
import type {
  ExpenseRecord,
  NavTab,
  OccupancySnapshotRecord,
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
} from '../types';
import {
  formatBDT,
  formatBillingMonth,
  getDueDateStatus,
  getLastNMonths,
  getUnitExpectedTotal,
  sumExtraFees,
} from '../lib/format';

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  snapshots: OccupancySnapshotRecord[];
  selectedPropertyId: string;
  selectedMonth: string;
  onNavigate: (tab: NavTab) => void;
  onQuickPay: (unit: UnitRecord) => void;
}

export function OverviewView({
  properties,
  units,
  payments,
  expenses,
  snapshots,
  selectedPropertyId,
  selectedMonth,
  onNavigate,
  onQuickPay,
}: Props) {
  const scopedProperties = useMemo(
    () =>
      selectedPropertyId === 'all'
        ? properties
        : properties.filter((p) => p.id === selectedPropertyId),
    [properties, selectedPropertyId]
  );

  const scopedUnits = useMemo(
    () =>
      selectedPropertyId === 'all'
        ? units
        : units.filter((u) => u.propertyId === selectedPropertyId),
    [units, selectedPropertyId]
  );

  const monthPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          p.billingMonth === selectedMonth &&
          (selectedPropertyId === 'all' || p.propertyId === selectedPropertyId)
      ),
    [payments, selectedMonth, selectedPropertyId]
  );

  const monthExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          e.billingMonth === selectedMonth &&
          (selectedPropertyId === 'all' || e.propertyId === selectedPropertyId)
      ),
    [expenses, selectedMonth, selectedPropertyId]
  );

  const metrics = useMemo(() => {
    const occupiedUnits = scopedUnits.filter((u) => u.status === 'occupied');
    const vacantUnits = scopedUnits.filter((u) => u.status === 'vacant');

    const totalBaseRent = scopedUnits.reduce((s, u) => s + (u.baseRent || 0), 0);
    const totalUtilityExpected = scopedUnits.reduce(
      (s, u) => s + (u.utilityFee || 0) + sumExtraFees(u),
      0
    );
    const grossExpectedAll = totalBaseRent + totalUtilityExpected;
    const lostRevenue = vacantUnits.reduce((s, u) => s + getUnitExpectedTotal(u), 0);
    const activeExpected = grossExpectedAll - lostRevenue;

    const totalCollected = monthPayments.reduce((s, p) => s + (p.tenantTotalPaid || 0), 0);
    const totalOwnerPayable = monthPayments.reduce((s, p) => s + (p.ownerPayoutAmount || 0), 0);
    const totalMarkup = monthPayments.reduce((s, p) => s + (p.managerMarkup || 0), 0);
    const totalExpenses = monthExpenses.reduce((s, e) => s + (e.amount || 0), 0);

    const winterBudget = scopedProperties.reduce(
      (s, p) => s + (p.winterElectricityBudget || 0) + (p.winterGasBudget || 0),
      0
    );
    const summerBudget = scopedProperties.reduce(
      (s, p) => s + (p.summerElectricityBudget || 0) + (p.summerGasBudget || 0),
      0
    );

    const collectionRate = activeExpected > 0 ? Math.min((totalCollected / activeExpected) * 100, 100) : 0;
    const occupancyRate =
      scopedUnits.length > 0 ? (occupiedUnits.length / scopedUnits.length) * 100 : 0;

    return {
      totalUnits: scopedUnits.length,
      occupiedCount: occupiedUnits.length,
      vacantCount: vacantUnits.length,
      totalBaseRent,
      totalUtilityExpected,
      grossExpectedAll,
      activeExpected,
      lostRevenue,
      totalCollected,
      totalOwnerPayable,
      totalMarkup,
      totalExpenses,
      netActual: totalCollected - totalExpenses,
      winterNet: grossExpectedAll - winterBudget,
      summerNet: grossExpectedAll - summerBudget,
      winterBudget,
      summerBudget,
      collectionRate,
      occupancyRate,
    };
  }, [scopedUnits, scopedProperties, monthPayments, monthExpenses]);

  // 6-month revenue vs expenses trend
  const cashflowChartData = useMemo(() => {
    const months = getLastNMonths(6, selectedMonth);
    return months.map((m) => {
      const mPay = payments.filter(
        (p) =>
          p.billingMonth === m &&
          (selectedPropertyId === 'all' || p.propertyId === selectedPropertyId)
      );
      const mExp = expenses.filter(
        (e) =>
          e.billingMonth === m &&
          (selectedPropertyId === 'all' || e.propertyId === selectedPropertyId)
      );
      const collected = mPay.reduce((s, p) => s + (p.tenantTotalPaid || 0), 0);
      const exp = mExp.reduce((s, e) => s + (e.amount || 0), 0);
      return {
        month: m.slice(5) + '/' + m.slice(2, 4),
        Collected: collected,
        Expenses: exp,
        Net: collected - exp,
      };
    });
  }, [payments, expenses, selectedMonth, selectedPropertyId]);

  // Occupancy trend from saved snapshots (falls back to current live rate)
  const occupancyTrendData = useMemo(() => {
    const months = getLastNMonths(6, selectedMonth);
    return months.map((m) => {
      const matching = snapshots.filter(
        (s) =>
          s.billingMonth === m &&
          (selectedPropertyId === 'all' || s.propertyId === selectedPropertyId)
      );
      if (matching.length > 0) {
        const total = matching.reduce((sum, s) => sum + s.totalUnits, 0);
        const occ = matching.reduce((sum, s) => sum + s.occupiedUnits, 0);
        return {
          month: m.slice(5) + '/' + m.slice(2, 4),
          Rate: total > 0 ? Number(((occ / total) * 100).toFixed(1)) : 0,
        };
      }
      return {
        month: m.slice(5) + '/' + m.slice(2, 4),
        Rate: m === selectedMonth ? Number(metrics.occupancyRate.toFixed(1)) : null,
      };
    });
  }, [snapshots, selectedMonth, selectedPropertyId, metrics.occupancyRate]);

  // Unpaid or partial occupied units for current month
  const unpaidUnits = useMemo(() => {
    return scopedUnits
      .filter((u) => u.status === 'occupied')
      .map((u) => {
        const expected = getUnitExpectedTotal(u);
        const paid = monthPayments
          .filter((p) => p.unitId === u.id)
          .reduce((s, p) => s + (p.tenantTotalPaid || 0), 0);
        const prop = properties.find((p) => p.id === u.propertyId);
        const dueDay = prop?.dueDay || 10;
        const dueState = getDueDateStatus(selectedMonth, dueDay);
        return { unit: u, propertyName: prop?.name || '', dueDay, expected, paid, due: Math.max(expected - paid, 0), dueState };
      })
      .filter((item) => item.due > 0)
      .sort((a, b) => b.due - a.due);
  }, [scopedUnits, monthPayments, properties, selectedMonth]);

  // Highlighted Millennium Market deed/advance summary if in scope
  const millenniumUnit = useMemo(
    () =>
      scopedUnits.find(
        (u) => (u.advanceRequired || 0) > 0 || (u.proposedNewRent || 0) > 0
      ),
    [scopedUnits]
  );

  return (
    <div className="space-y-6">
      {/* Primary Financial Ledger KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Gross Monthly Potential</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatBDT(metrics.grossExpectedAll)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Base {formatBDT(metrics.totalBaseRent)} · Utility {formatBDT(metrics.totalUtilityExpected)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">
            Collected ({formatBillingMonth(selectedMonth)})
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {formatBDT(metrics.totalCollected)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.collectionRate.toFixed(1)}% of {formatBDT(metrics.activeExpected)} due
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Seasonal Net Projections</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatBDT(metrics.winterNet)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Winter {formatBDT(metrics.winterNet)} · Summer {formatBDT(metrics.summerNet)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Occupancy & Vacant Loss</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.occupancyRate.toFixed(1)}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.occupiedCount}/{metrics.totalUnits} occupied
            {metrics.lostRevenue > 0 ? ` · ${formatBDT(metrics.lostRevenue)} lost` : ' · No vacancy'}
          </p>
        </div>
      </section>

      {/* Private Manager Reconciliation Row */}
      <section className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Private Manager Reconciliation · {formatBillingMonth(selectedMonth)}</p>
          <p className="text-sm text-slate-600 mt-0.5">
            Confidential markup totals are excluded from Tenant Receipts and Owner Payout Statements.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-left lg:text-right">
          <div>
            <p className="text-xs text-slate-500">Tenant Collected</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {formatBDT(metrics.totalCollected)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Owner Payable</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {formatBDT(metrics.totalOwnerPayable)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Expenses Logged</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-amber-700">
              {formatBDT(metrics.totalExpenses)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Your Markup Kept</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-blue-700">
              {formatBDT(metrics.totalMarkup)}
            </p>
          </div>
        </div>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">6-Month Collection vs Expenses</h3>
              <p className="text-xs text-slate-500 mt-0.5">Monthly cashflow in BDT (৳)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Manage Expenses
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflowChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: unknown) => formatBDT(Number(value) || 0)}
                  contentStyle={{ borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
                />
                <Bar dataKey="Collected" fill="#0f172a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Expenses" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Occupancy Rate Trend</h3>
              <p className="text-xs text-slate-500 mt-0.5">Historical monthly snapshots (%)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('units')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Units
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={occupancyTrendData} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: unknown) => `${Number(value) || 0}%`}
                  contentStyle={{ borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
                />
                <Line
                  type="monotone"
                  dataKey="Rate"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  connectNulls
                  dot={{ r: 3.5, fill: '#1d4ed8' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Millennium Market Deed & Advance Watchlist + Pending Collections */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pending Collections · {formatBillingMonth(selectedMonth)}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {unpaidUnits.length === 0
                  ? 'All occupied units are settled for this billing period.'
                  : `${unpaidUnits.length} unit(s) with remaining balance`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sms')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Send SMS Reminders
            </button>
          </div>
          {unpaidUnits.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No pending rent balances for {formatBillingMonth(selectedMonth)}.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {unpaidUnits.slice(0, 8).map((row) => (
                  <div key={row.unit.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {row.unit.unitLabel}
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {row.unit.tenantName || 'Unnamed Tenant'} · {row.propertyName}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                          row.dueState === 'past_due'
                            ? 'text-red-700'
                            : row.dueState === 'due_soon'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {row.dueState === 'past_due'
                          ? `Overdue`
                          : row.dueState === 'due_soon'
                            ? `Due ${row.dueDay}th`
                            : `Due ${row.dueDay}th`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-600">
                        Due{' '}
                        <span className="font-mono font-bold text-red-700 text-sm tabular-nums">
                          {formatBDT(row.due)}
                        </span>
                        <span className="text-slate-400"> / {formatBDT(row.expected)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onQuickPay(row.unit)}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                      >
                        Record
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="text-left px-5 py-2.5">Unit / Tenant</th>
                      <th className="text-left px-3 py-2.5">Property</th>
                      <th className="text-left px-3 py-2.5">Status</th>
                      <th className="text-right px-3 py-2.5">Expected</th>
                      <th className="text-right px-3 py-2.5">Balance Due</th>
                      <th className="text-right px-5 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unpaidUnits.slice(0, 8).map((row) => (
                      <tr key={row.unit.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-2.5">
                          <div className="font-medium text-slate-900">{row.unit.unitLabel}</div>
                          <div className="text-xs text-slate-500">
                            {row.unit.tenantName || 'Unnamed Tenant'}
                            {row.unit.businessName ? ` · ${row.unit.businessName}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 text-xs whitespace-nowrap">
                          {row.propertyName}
                        </td>
                        <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              row.dueState === 'past_due'
                                ? 'text-red-700'
                                : row.dueState === 'due_soon'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {row.dueState === 'past_due'
                              ? `Overdue (Due ${row.dueDay}th)`
                              : row.dueState === 'due_soon'
                                ? `Due Soon (${row.dueDay}th)`
                                : `Due ${row.dueDay}th`}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatBDT(row.expected)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-red-700">
                          {formatBDT(row.due)}
                        </td>
                        <td className="px-5 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onQuickPay(row.unit)}
                            className="text-xs font-medium text-slate-900 hover:text-blue-700 underline underline-offset-2"
                          >
                            Record
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {unpaidUnits.length > 8 && (
                <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 text-xs text-slate-500 flex justify-between items-center gap-2">
                  <span>Showing 8 of {unpaidUnits.length} unpaid units</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('ledger')}
                    className="font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Open Full Ledger
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Deed Renewal & Advance Balance Highlight */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-slate-900 mb-1">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <h3 className="text-sm font-semibold">Key Lease & Advance Tracker</h3>
            </div>
            {millenniumUnit ? (
              <div className="mt-3 space-y-3">
                <div className="border-b border-slate-100 pb-3">
                  <p className="text-sm font-semibold text-slate-900">
                    {millenniumUnit.unitLabel} — {millenniumUnit.tenantName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Current rent {formatBDT(millenniumUnit.baseRent)}/mo · Deed expires{' '}
                    {millenniumUnit.deedExpiryDate || 'Dec 2028'}
                  </p>
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Proposed Renewal Rent</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatBDT(millenniumUnit.proposedNewRent || 0)}/mo
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Required Advance Deposit</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {formatBDT(millenniumUnit.advanceRequired || 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Advance Paid to Date</dt>
                    <dd className="font-mono tabular-nums text-emerald-700 font-medium">
                      {formatBDT(millenniumUnit.advancePaid || 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-2">
                    <dt className="font-medium text-slate-700">Remaining Advance Due</dt>
                    <dd className="font-mono tabular-nums font-semibold text-red-700">
                      {formatBDT(
                        Math.max(
                          (millenniumUnit.advanceRequired || 0) -
                            (millenniumUnit.advancePaid || 0),
                          0
                        )
                      )}
                    </dd>
                  </div>
                </dl>
                {millenniumUnit.scheduleNote && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5 leading-relaxed">
                    {millenniumUnit.scheduleNote}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-3">
                No active advance deposit or renewal terms recorded in the selected scope.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="mt-4 w-full px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
          >
            Generate Deed / Statement PDF
          </button>
        </div>
      </section>
    </div>
  );
}

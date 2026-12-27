import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExpenseCategory,
  ExpenseRecord,
  ExpenseStatus,
  PropertyRecord,
  SeasonTag,
} from '../types';
import { formatBDT, formatBillingMonth, formatShortDate, getTodayISO } from '../lib/format';

const CATEGORIES: ExpenseCategory[] = [
  'Electricity',
  'Gas',
  'Maintenance',
  'Property Tax',
  'Water',
  'Security',
  'Other',
];

function getPreviousMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const date = new Date(y, m - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getEffectiveStatus(exp: ExpenseRecord): ExpenseStatus {
  return exp.status === 'pending' ? 'pending' : 'paid';
}

function getEffectiveDeduct(exp: ExpenseRecord): boolean {
  return exp.deductFromOwner !== false;
}

interface BudgetValues {
  winterElectricityBudget: number;
  winterGasBudget: number;
  summerElectricityBudget: number;
  summerGasBudget: number;
}

interface Props {
  properties: PropertyRecord[];
  expenses: ExpenseRecord[];
  selectedPropertyId: string;
  selectedMonth: string;
  onSaveExpense: (
    data: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
  onToggleExpenseStatus: (expense: ExpenseRecord) => Promise<void>;
  onCopyFromMonth: (fromMonth: string, toMonth: string, propertyScopeId: string) => Promise<void>;
  onUpdatePropertyBudgets: (propertyId: string, budgets: BudgetValues) => Promise<void>;
}

export function ExpensesView({
  properties,
  expenses,
  selectedPropertyId,
  selectedMonth,
  onSaveExpense,
  onDeleteExpense,
  onToggleExpenseStatus,
  onCopyFromMonth,
  onUpdatePropertyBudgets,
}: Props) {
  const [catFilter, setCatFilter] = useState<'all' | ExpenseCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExpenseStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copying, setCopying] = useState(false);

  // Add / Edit Expense Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [propId, setPropId] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Maintenance');
  const [seasonTag, setSeasonTag] = useState<SeasonTag>('Regular');
  const [billingMonth, setBillingMonth] = useState(selectedMonth);
  const [expenseDate, setExpenseDate] = useState(getTodayISO());
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [vendor, setVendor] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ExpenseStatus>('paid');
  const [deductFromOwner, setDeductFromOwner] = useState(true);

  // Edit Utility Estimates Modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetPropId, setBudgetPropId] = useState('');
  const [bWinElec, setBWinElec] = useState(0);
  const [bWinGas, setBWinGas] = useState(0);
  const [bSumElec, setBSumElec] = useState(0);
  const [bSumGas, setBSumGas] = useState(0);
  const [savingBudgets, setSavingBudgets] = useState(false);

  const prevMonth = useMemo(() => getPreviousMonth(selectedMonth), [selectedMonth]);

  const monthExpensesAllCats = useMemo(
    () =>
      expenses
        .filter((e) => selectedPropertyId === 'all' || e.propertyId === selectedPropertyId)
        .filter((e) => e.billingMonth === selectedMonth),
    [expenses, selectedPropertyId, selectedMonth]
  );

  const prevMonthCount = useMemo(
    () =>
      expenses
        .filter((e) => selectedPropertyId === 'all' || e.propertyId === selectedPropertyId)
        .filter((e) => e.billingMonth === prevMonth).length,
    [expenses, selectedPropertyId, prevMonth]
  );

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthExpensesAllCats
      .filter((e) => catFilter === 'all' || e.category === catFilter)
      .filter((e) => statusFilter === 'all' || getEffectiveStatus(e) === statusFilter)
      .filter(
        (e) =>
          !q ||
          e.title.toLowerCase().includes(q) ||
          (e.vendor || '').toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
      )
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [monthExpensesAllCats, catFilter, statusFilter, searchQuery]);

  const metrics = useMemo(() => {
    let paidTotal = 0;
    let paidCount = 0;
    let pendingTotal = 0;
    let pendingCount = 0;
    let ownerDeductiblePaid = 0;
    let actualUtility = 0;
    const catTotals: Record<string, number> = {};

    monthExpensesAllCats.forEach((e) => {
      const st = getEffectiveStatus(e);
      if (st === 'paid') {
        paidTotal += e.amount;
        paidCount += 1;
        if (getEffectiveDeduct(e)) {
          ownerDeductiblePaid += e.amount;
        }
      } else {
        pendingTotal += e.amount;
        pendingCount += 1;
      }
      if (e.category === 'Electricity' || e.category === 'Gas') {
        actualUtility += e.amount;
      }
      catTotals[e.category] = (catTotals[e.category] || 0) + e.amount;
    });

    const catBreakdown = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
    return {
      paidTotal,
      paidCount,
      pendingTotal,
      pendingCount,
      ownerDeductiblePaid,
      actualUtility,
      catBreakdown,
    };
  }, [monthExpensesAllCats]);

  const activeSeason: 'Winter' | 'Summer' = useMemo(() => {
    const m = Number(selectedMonth.split('-')[1] || 1);
    return m === 11 || m === 12 || m === 1 || m === 2 ? 'Winter' : 'Summer';
  }, [selectedMonth]);

  const estimateSummary = useMemo(() => {
    const scopedProps =
      selectedPropertyId === 'all'
        ? properties
        : properties.filter((p) => p.id === selectedPropertyId);
    const elec = scopedProps.reduce(
      (s, p) =>
        s +
        (activeSeason === 'Winter'
          ? p.winterElectricityBudget || 0
          : p.summerElectricityBudget || 0),
      0
    );
    const gas = scopedProps.reduce(
      (s, p) =>
        s +
        (activeSeason === 'Winter' ? p.winterGasBudget || 0 : p.summerGasBudget || 0),
      0
    );
    const total = elec + gas;
    const pct = total > 0 ? Math.round((metrics.actualUtility / total) * 100) : 0;
    const diff = metrics.actualUtility - total;
    return { elec, gas, total, pct, diff };
  }, [properties, selectedPropertyId, activeSeason, metrics.actualUtility]);

  function openNew() {
    setEditing(null);
    setPropId(selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || '');
    setCategory('Maintenance');
    setSeasonTag('Regular');
    setBillingMonth(selectedMonth);
    setExpenseDate(
      getTodayISO().startsWith(selectedMonth) ? getTodayISO() : `${selectedMonth}-01`
    );
    setTitle('');
    setAmount(0);
    setVendor('');
    setNotes('');
    setStatus('paid');
    setDeductFromOwner(true);
    setModalOpen(true);
  }

  function openEdit(exp: ExpenseRecord) {
    setEditing(exp);
    setPropId(exp.propertyId);
    setCategory(exp.category);
    setSeasonTag(exp.seasonTag);
    setBillingMonth(exp.billingMonth);
    setExpenseDate(exp.expenseDate);
    setTitle(exp.title);
    setAmount(exp.amount);
    setVendor(exp.vendor || '');
    setNotes(exp.notes || '');
    setStatus(getEffectiveStatus(exp));
    setDeductFromOwner(getEffectiveDeduct(exp));
    setModalOpen(true);
  }

  function openBudgetModal(targetId?: string) {
    const chosenId =
      targetId ||
      (selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || '');
    const prop = properties.find((p) => p.id === chosenId);
    setBudgetPropId(chosenId);
    setBWinElec(prop?.winterElectricityBudget || 0);
    setBWinGas(prop?.winterGasBudget || 0);
    setBSumElec(prop?.summerElectricityBudget || 0);
    setBSumGas(prop?.summerGasBudget || 0);
    setBudgetModalOpen(true);
  }

  function handleBudgetPropChange(nextId: string) {
    const prop = properties.find((p) => p.id === nextId);
    setBudgetPropId(nextId);
    setBWinElec(prop?.winterElectricityBudget || 0);
    setBWinGas(prop?.winterGasBudget || 0);
    setBSumElec(prop?.summerElectricityBudget || 0);
    setBSumGas(prop?.summerGasBudget || 0);
  }

  async function handleBudgetSubmit(e: FormEvent) {
    e.preventDefault();
    if (!budgetPropId) return;
    setSavingBudgets(true);
    try {
      await onUpdatePropertyBudgets(budgetPropId, {
        winterElectricityBudget: Math.max(Number(bWinElec) || 0, 0),
        winterGasBudget: Math.max(Number(bWinGas) || 0, 0),
        summerElectricityBudget: Math.max(Number(bSumElec) || 0, 0),
        summerGasBudget: Math.max(Number(bSumGas) || 0, 0),
      });
      setBudgetModalOpen(false);
    } finally {
      setSavingBudgets(false);
    }
  }

  async function handleCopyLastMonth() {
    if (prevMonthCount === 0 || copying) return;
    setCopying(true);
    try {
      await onCopyFromMonth(prevMonth, selectedMonth, selectedPropertyId);
    } finally {
      setCopying(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!propId || !title.trim()) return;
    await onSaveExpense(
      {
        propertyId: propId,
        category,
        seasonTag,
        billingMonth,
        expenseDate,
        title: title.trim(),
        amount: Math.max(Number(amount) || 0, 0),
        vendor: vendor.trim(),
        notes: notes.trim(),
        status,
        deductFromOwner,
      },
      editing?.id
    );
    setModalOpen(false);
  }

  const barTone =
    estimateSummary.total > 0 && estimateSummary.diff > 0
      ? 'bg-red-600'
      : estimateSummary.pct >= 85
        ? 'bg-amber-500'
        : 'bg-slate-900';

  return (
    <div className="space-y-5">
      {/* KPI Summary Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">
            Actual Paid ({formatBillingMonth(selectedMonth)})
          </p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
            {formatBDT(metrics.paidTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.paidCount} finalized bill{metrics.paidCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Pending / Unpaid Bills</p>
          <p
            className={`text-2xl font-mono tabular-nums font-semibold mt-1 ${
              metrics.pendingTotal > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatBDT(metrics.pendingTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.pendingCount > 0
              ? `${metrics.pendingCount} awaiting payment`
              : 'All bills settled'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Utilities vs. {activeSeason} Est.
              </p>
              {properties.length > 0 && (
                <button
                  type="button"
                  onClick={() => openBudgetModal()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Edit
                </button>
              )}
            </div>
            <p className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">
              {formatBDT(metrics.actualUtility)}
              {estimateSummary.total > 0 && (
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  / {formatBDT(estimateSummary.total)}
                </span>
              )}
            </p>
          </div>
          {estimateSummary.total > 0 ? (
            <div className="mt-2 space-y-1">
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${barTone}`}
                  style={{ width: `${Math.min(estimateSummary.pct, 100)}%` }}
                />
              </div>
              <p
                className={`text-xs ${
                  estimateSummary.diff > 0
                    ? 'text-red-700 font-medium'
                    : estimateSummary.pct >= 85
                      ? 'text-amber-700'
                      : 'text-slate-500'
                }`}
              >
                {estimateSummary.diff > 0
                  ? `Over estimate by ${formatBDT(estimateSummary.diff)}`
                  : `Elec ${formatBDT(estimateSummary.elec)} · Gas ${formatBDT(estimateSummary.gas)}`}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-1">
              Reference only — click Edit to set target
            </p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Owner-Deductible (Paid)</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-emerald-700 mt-1">
            {formatBDT(metrics.ownerDeductiblePaid)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Default deduction on Owner Statement
          </p>
        </div>
      </section>

      {/* Main Expenses Table Card */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Toolbar Row 1: Categories + Primary Add Action */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                catFilter === 'all' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  catFilter === c ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Expense
          </button>
        </div>

        {/* Toolbar Row 2: Search + Status Filter + Copy From Last Month */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
            <label className="relative flex-1 max-w-xs min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or vendor..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400"
              />
            </label>

            <div className="flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-md">
              {(['all', 'paid', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap capitalize ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={prevMonthCount === 0 || copying}
            onClick={handleCopyLastMonth}
            title={
              prevMonthCount === 0
                ? `No expenses logged in ${formatBillingMonth(prevMonth)}`
                : `Copy ${prevMonthCount} expense(s) from ${formatBillingMonth(prevMonth)} as Pending drafts`
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            {copying
              ? 'Copying...'
              : `Copy from ${formatBillingMonth(prevMonth).split(' ')[0]}${
                  prevMonthCount > 0 ? ` (${prevMonthCount})` : ''
                }`}
          </button>
        </div>

        {/* Quiet Inline Category Breakdown */}
        {metrics.catBreakdown.length > 0 && (
          <div className="px-5 py-2 border-b border-slate-100 text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-slate-700">Month mix:</span>
            {metrics.catBreakdown.map(([cat, val], idx) => (
              <span key={cat} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                {idx > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                <span>{cat}</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {formatBDT(val)}
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {filteredExpenses.map((exp) => {
            const prop = properties.find((p) => p.id === exp.propertyId);
            const st = getEffectiveStatus(exp);
            const deduct = getEffectiveDeduct(exp);
            return (
              <div key={exp.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{exp.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatShortDate(exp.expenseDate)} · {prop?.name || ''}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                    {formatBDT(exp.amount)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="text-slate-600">
                    {exp.category}
                    {exp.seasonTag !== 'Regular' && ` · ${exp.seasonTag}`}
                    {exp.vendor && ` · ${exp.vendor}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={
                      st === 'paid'
                        ? 'text-emerald-700 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {st === 'paid' ? 'Paid' : 'Pending'}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className={deduct ? 'text-slate-600' : 'text-slate-400'}>
                    {deduct ? 'Deducts from owner' : 'Not on owner stmt'}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {st === 'pending' && (
                    <button
                      type="button"
                      onClick={() => onToggleExpenseStatus(exp)}
                      className="flex-1 inline-flex items-center justify-center gap-1 min-h-[40px] px-3 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark Paid
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(exp)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(exp)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}

          {filteredExpenses.length === 0 && (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-slate-500">
                {monthExpensesAllCats.length === 0
                  ? `No expenses logged for ${formatBillingMonth(selectedMonth)}.`
                  : 'No expenses match your current filter or search.'}
              </p>
              {monthExpensesAllCats.length === 0 && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openNew}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    <Plus className="w-4 h-4" />
                    Add First Expense
                  </button>
                  {prevMonthCount > 0 && (
                    <button
                      type="button"
                      disabled={copying}
                      onClick={handleCopyLastMonth}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Copy className="w-4 h-4" />
                      Copy {prevMonthCount} from {formatBillingMonth(prevMonth)}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="text-left px-5 py-2.5">Date</th>
                <th className="text-left px-3 py-2.5">Title &amp; Details</th>
                <th className="text-left px-3 py-2.5">Property</th>
                <th className="text-left px-3 py-2.5">Status &amp; Owner Rule</th>
                <th className="text-right px-3 py-2.5">Amount</th>
                <th className="text-right px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.map((exp) => {
                const prop = properties.find((p) => p.id === exp.propertyId);
                const st = getEffectiveStatus(exp);
                const deduct = getEffectiveDeduct(exp);
                return (
                  <tr key={exp.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(exp.expenseDate)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{exp.title}</div>
                      <div className="text-xs text-slate-500">
                        {exp.category}
                        {exp.seasonTag !== 'Regular' && ` · ${exp.seasonTag}`}
                        {exp.vendor && ` · ${exp.vendor}`}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {prop?.name || ''}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <span
                        className={
                          st === 'paid'
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {st === 'paid' ? 'Paid' : 'Pending'}
                      </span>
                      <span className="text-slate-300 mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className={deduct ? 'text-slate-600' : 'text-slate-400'}>
                        {deduct ? 'Deducts from owner' : 'Not on owner stmt'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatBDT(exp.amount)}
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {st === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onToggleExpenseStatus(exp)}
                            title="Mark Paid"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          title="Edit expense"
                          className="p-1 text-slate-500 hover:text-blue-700"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp)}
                          title="Delete expense"
                          className="p-1 text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center space-y-3">
                    <p className="text-sm text-slate-500">
                      {monthExpensesAllCats.length === 0
                        ? `No expenses logged for ${formatBillingMonth(selectedMonth)}.`
                        : 'No expenses match your current filter or search.'}
                    </p>
                    {monthExpensesAllCats.length === 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={openNew}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Expense
                        </button>
                        {prevMonthCount > 0 && (
                          <button
                            type="button"
                            disabled={copying}
                            onClick={handleCopyLastMonth}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy {prevMonthCount} from {formatBillingMonth(prevMonth)}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-lg">
            <div className="modal-header">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Expense' : 'Record Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close expense modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">Property</span>
                  <select
                    value={propId}
                    onChange={(e) => setPropId(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Season Tag</span>
                  <select
                    value={seasonTag}
                    onChange={(e) => setSeasonTag(e.target.value as SeasonTag)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="Regular">Regular</option>
                    <option value="Winter">Winter</option>
                    <option value="Summer">Summer</option>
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
                  <span className="text-xs font-medium text-slate-700">Expense Date</span>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">Title / Description</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Holding Property Tax or Water Pump Repair"
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Amount (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Vendor / Authority</span>
                  <input
                    type="text"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </label>
              </div>

              <div className="pt-1 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-700">Payment Status</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setStatus('paid')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                        status === 'paid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Paid
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatus('pending')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                        status === 'pending'
                          ? 'bg-white text-amber-800 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Pending
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={deductFromOwner}
                    onChange={(e) => setDeductFromOwner(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-xs text-slate-700 leading-snug">
                    Deduct from Owner Payout Statement
                    <span className="block text-[11px] text-slate-500">
                      Uncheck for costs you cover yourself or bills not deducted from owner rent.
                    </span>
                  </span>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Notes</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
                />
              </label>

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
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Seasonal Utility Estimates Modal */}
      {budgetModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-panel sm:max-w-md">
            <div className="modal-header">
              <h2 className="text-base font-semibold text-slate-900">Edit Utility Estimates</h2>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close utility estimates modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBudgetSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <p className="text-xs text-slate-500">
                These estimates are reference targets for tracking rising bills. They are never automatically deducted from owner statements.
              </p>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Property</span>
                <select
                  value={budgetPropId}
                  onChange={(e) => handleBudgetPropChange(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Winter Electricity (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bWinElec}
                    onChange={(e) => setBWinElec(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Winter Gas (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bWinGas}
                    onChange={(e) => setBWinGas(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Summer Electricity (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bSumElec}
                    onChange={(e) => setBSumElec(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Summer Gas (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bSumGas}
                    onChange={(e) => setBSumGas(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </label>
              </div>

              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBudgets}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingBudgets ? 'Saving...' : 'Save Estimates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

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
      ? 'bg-[#b91c1c]'
      : estimateSummary.pct >= 85
        ? 'bg-[#b45309]'
        : 'bg-[#065f46]';

  return (
    <div className="space-y-5 animate-fade-in">
      {/* KPI Summary Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">
            Actual Paid ({formatBillingMonth(selectedMonth)})
          </p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-[#0f1a17] mt-1.5">
            {formatBDT(metrics.paidTotal)}
          </p>
          <p className="text-xs text-[#6a7c76] mt-1">
            {metrics.paidCount} finalized bill{metrics.paidCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">Pending / Unpaid Bills</p>
          <p
            className={`text-2xl font-mono tabular-nums font-semibold mt-1.5 ${
              metrics.pendingTotal > 0 ? 'text-[#b45309]' : 'text-[#0f1a17]'
            }`}
          >
            {formatBDT(metrics.pendingTotal)}
          </p>
          <p className="text-xs text-[#6a7c76] mt-1">
            {metrics.pendingCount > 0
              ? `${metrics.pendingCount} awaiting payment`
              : 'All bills settled'}
          </p>
        </div>

        <div className="ui-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#52635e]">
                Utilities vs. {activeSeason} Est.
              </p>
              {properties.length > 0 && (
                <button
                  type="button"
                  onClick={() => openBudgetModal()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#065f46] hover:text-[#047857] whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Edit
                </button>
              )}
            </div>
            <p className="text-2xl font-mono tabular-nums font-semibold text-[#0f1a17] mt-1.5">
              {formatBDT(metrics.actualUtility)}
              {estimateSummary.total > 0 && (
                <span className="text-xs font-normal text-[#6a7c76] ml-1.5">
                  / {formatBDT(estimateSummary.total)}
                </span>
              )}
            </p>
          </div>
          {estimateSummary.total > 0 ? (
            <div className="mt-2.5 space-y-1">
              <div className="h-1.5 w-full bg-[#e8ede9] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barTone}`}
                  style={{ width: `${Math.min(estimateSummary.pct, 100)}%` }}
                />
              </div>
              <p
                className={`text-xs ${
                  estimateSummary.diff > 0
                    ? 'text-[#b91c1c] font-medium'
                    : estimateSummary.pct >= 85
                      ? 'text-[#b45309]'
                      : 'text-[#6a7c76]'
                }`}
              >
                {estimateSummary.diff > 0
                  ? `Over estimate by ${formatBDT(estimateSummary.diff)}`
                  : `Elec ${formatBDT(estimateSummary.elec)} · Gas ${formatBDT(estimateSummary.gas)}`}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6a7c76] mt-1">
              Reference only — click Edit to set target
            </p>
          )}
        </div>

        <div className="ui-card p-5">
          <p className="text-xs font-medium text-[#52635e]">Owner-Deductible (Paid)</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-[#065f46] mt-1.5">
            {formatBDT(metrics.ownerDeductiblePaid)}
          </p>
          <p className="text-xs text-[#6a7c76] mt-1">
            Default deduction on Owner Statement
          </p>
        </div>
      </section>

      {/* Main Expenses Table Card */}
      <section className="ui-card overflow-hidden">
        {/* Toolbar Row 1: Categories + Primary Add Action */}
        <div className="px-5 py-4 border-b border-[#e8ede9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                catFilter === 'all'
                  ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                  : 'text-[#52635e] hover:text-[#0f1a17]'
              }`}
            >
              All
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  catFilter === c
                    ? 'bg-white text-[#065f46] font-semibold shadow-[0_1px_2px_rgba(15,26,23,0.06)]'
                    : 'text-[#52635e] hover:text-[#0f1a17]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openNew}
            className="ui-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Expense
          </button>
        </div>

        {/* Toolbar Row 2: Search + Status Filter + Copy From Last Month */}
        <div className="px-5 py-3 border-b border-[#e8ede9] bg-[#f8faf9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
            <label className="relative flex-1 max-w-xs min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#6a7c76] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or vendor..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#dce4e0] rounded-lg text-[#0f1a17] placeholder:text-[#6a7c76]"
              />
            </label>

            <div className="flex items-center gap-1 p-0.5 bg-white border border-[#dce4e0] rounded-lg">
              {(['all', 'paid', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-[#065f46] text-white font-semibold'
                      : 'text-[#52635e] hover:text-[#0f1a17]'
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#edf1ef] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <Copy className="w-3.5 h-3.5 text-[#065f46]" />
            {copying
              ? 'Copying...'
              : `Copy from ${formatBillingMonth(prevMonth).split(' ')[0]}${
                  prevMonthCount > 0 ? ` (${prevMonthCount})` : ''
                }`}
          </button>
        </div>

        {/* Quiet Inline Category Breakdown */}
        {metrics.catBreakdown.length > 0 && (
          <div className="px-5 py-2.5 border-b border-[#edf1ef] text-xs text-[#52635e] flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[#33413d]">Month mix:</span>
            {metrics.catBreakdown.map(([cat, val], idx) => (
              <span key={cat} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                {idx > 0 && <span className="text-[#dce4e0]" aria-hidden="true">·</span>}
                <span>{cat}</span>
                <span className="font-mono tabular-nums text-[#0f1a17] font-medium">
                  {formatBDT(val)}
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-[#edf1ef]">
          {filteredExpenses.map((exp) => {
            const prop = properties.find((p) => p.id === exp.propertyId);
            const st = getEffectiveStatus(exp);
            const deduct = getEffectiveDeduct(exp);
            return (
              <div key={exp.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0f1a17]">{exp.title}</div>
                    <div className="text-xs text-[#6a7c76] mt-0.5">
                      {formatShortDate(exp.expenseDate)} · {prop?.name || ''}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums font-semibold text-[#0f1a17] shrink-0">
                    {formatBDT(exp.amount)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="text-[#52635e]">
                    {exp.category}
                    {exp.seasonTag !== 'Regular' && ` · ${exp.seasonTag}`}
                    {exp.vendor && ` · ${exp.vendor}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={
                      st === 'paid'
                        ? 'text-[#065f46] font-semibold'
                        : 'text-[#b45309] font-semibold'
                    }
                  >
                    {st === 'paid' ? 'Paid' : 'Pending'}
                  </span>
                  <span className="text-[#dce4e0]" aria-hidden="true">·</span>
                  <span className={deduct ? 'text-[#52635e]' : 'text-[#6a7c76]'}>
                    {deduct ? 'Deducts from owner' : 'Not on owner stmt'}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {st === 'pending' && (
                    <button
                      type="button"
                      onClick={() => onToggleExpenseStatus(exp)}
                      className="flex-1 inline-flex items-center justify-center gap-1 min-h-[40px] px-3 text-xs font-semibold text-[#065f46] bg-[#ecfdf5] border border-[#a7f3d0] rounded-lg hover:bg-[#d1fae5] whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark Paid
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(exp)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(exp)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-[#b91c1c] bg-white border border-red-200 rounded-lg hover:bg-red-50"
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
              <p className="text-sm text-[#6a7c76]">
                {monthExpensesAllCats.length === 0
                  ? `No expenses logged for ${formatBillingMonth(selectedMonth)}.`
                  : 'No expenses match your current filter or search.'}
              </p>
              {monthExpensesAllCats.length === 0 && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openNew}
                    className="ui-btn-primary inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-xs rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Add First Expense
                  </button>
                  {prevMonthCount > 0 && (
                    <button
                      type="button"
                      disabled={copying}
                      onClick={handleCopyLastMonth}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] disabled:opacity-50"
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
              <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                <th className="text-left px-5 py-2.5">Date</th>
                <th className="text-left px-3 py-2.5">Title &amp; Details</th>
                <th className="text-left px-3 py-2.5">Property</th>
                <th className="text-left px-3 py-2.5">Status &amp; Owner Rule</th>
                <th className="text-right px-3 py-2.5">Amount</th>
                <th className="text-right px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ef]">
              {filteredExpenses.map((exp) => {
                const prop = properties.find((p) => p.id === exp.propertyId);
                const st = getEffectiveStatus(exp);
                const deduct = getEffectiveDeduct(exp);
                return (
                  <tr key={exp.id} className="hover:bg-[#f8faf9] transition-colors">
                    <td className="px-5 py-3 text-xs text-[#52635e] whitespace-nowrap">
                      {formatShortDate(exp.expenseDate)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-[#0f1a17]">{exp.title}</div>
                      <div className="text-xs text-[#6a7c76]">
                        {exp.category}
                        {exp.seasonTag !== 'Regular' && ` · ${exp.seasonTag}`}
                        {exp.vendor && ` · ${exp.vendor}`}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#52635e] whitespace-nowrap">
                      {prop?.name || ''}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          st === 'paid'
                            ? 'text-[#065f46] font-semibold'
                            : 'text-[#b45309] font-semibold'
                        }
                      >
                        {st === 'paid' ? 'Paid' : 'Pending'}
                      </span>
                      <span className="text-[#dce4e0] mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className={deduct ? 'text-[#52635e]' : 'text-[#6a7c76]'}>
                        {deduct ? 'Deducts from owner' : 'Not on owner stmt'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#0f1a17] whitespace-nowrap">
                      {formatBDT(exp.amount)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {st === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onToggleExpenseStatus(exp)}
                            title="Mark Paid"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#065f46] bg-[#ecfdf5] border border-[#a7f3d0] rounded-md hover:bg-[#d1fae5] whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          title="Edit expense"
                          className="p-1.5 text-[#52635e] hover:text-[#065f46] hover:bg-[#ecfdf5] rounded-md transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp)}
                          title="Delete expense"
                          className="p-1.5 text-[#52635e] hover:text-[#b91c1c] hover:bg-red-50 rounded-md transition-colors"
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
                    <p className="text-sm text-[#6a7c76]">
                      {monthExpensesAllCats.length === 0
                        ? `No expenses logged for ${formatBillingMonth(selectedMonth)}.`
                        : 'No expenses match your current filter or search.'}
                    </p>
                    {monthExpensesAllCats.length === 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={openNew}
                          className="ui-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Expense
                        </button>
                        {prevMonthCount > 0 && (
                          <button
                            type="button"
                            disabled={copying}
                            onClick={handleCopyLastMonth}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5] disabled:opacity-50"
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
          <div className="modal-panel sm:max-w-lg animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">
                {editing ? 'Edit Expense' : 'Record Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close expense modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#33413d]">Property</span>
                  <select
                    value={propId}
                    onChange={(e) => setPropId(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Season Tag</span>
                  <select
                    value={seasonTag}
                    onChange={(e) => setSeasonTag(e.target.value as SeasonTag)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
                  >
                    <option value="Regular">Regular</option>
                    <option value="Winter">Winter</option>
                    <option value="Summer">Summer</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Billing Month</span>
                  <input
                    type="month"
                    value={billingMonth}
                    onChange={(e) => setBillingMonth(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Expense Date</span>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#33413d]">Title / Description</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Holding Property Tax or Water Pump Repair"
                    required
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Amount (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Vendor / Authority</span>
                  <input
                    type="text"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>

              <div className="pt-1 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#33413d]">Payment Status</span>
                  <div className="flex items-center gap-1 p-0.5 bg-[#f4f6f5] border border-[#e8ede9] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setStatus('paid')}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        status === 'paid' ? 'bg-white text-[#065f46] font-semibold' : 'text-[#52635e]'
                      }`}
                    >
                      Paid
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatus('pending')}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        status === 'pending'
                          ? 'bg-white text-[#b45309] font-semibold'
                          : 'text-[#52635e]'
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
                    className="mt-0.5 rounded border-[#dce4e0] accent-[#065f46]"
                  />
                  <span className="text-xs text-[#33413d] leading-snug">
                    Deduct from Owner Payout Statement
                    <span className="block text-[11px] text-[#6a7c76]">
                      Uncheck for costs you cover yourself or bills not deducted from owner rent.
                    </span>
                  </span>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Notes</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs border border-[#dce4e0] rounded-lg"
                />
              </label>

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
          <div className="modal-panel sm:max-w-md animate-panel-settle">
            <div className="modal-header">
              <h2 className="font-display text-base font-semibold text-[#0f1a17]">Edit Utility Estimates</h2>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52635e] hover:text-[#0f1a17] rounded-lg hover:bg-[#e8ede9] transition-colors"
                aria-label="Close utility estimates modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBudgetSubmit} className="flex-1 flex flex-col min-h-0">
              <div className="modal-body space-y-4">
              <p className="text-xs text-[#52635e]">
                These estimates are reference targets for tracking rising bills. They are never automatically deducted from owner statements.
              </p>
              <label className="block">
                <span className="text-xs font-medium text-[#33413d]">Property</span>
                <select
                  value={budgetPropId}
                  onChange={(e) => handleBudgetPropChange(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-lg bg-white"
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
                  <span className="text-xs font-medium text-[#33413d]">Winter Electricity (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bWinElec}
                    onChange={(e) => setBWinElec(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Winter Gas (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bWinGas}
                    onChange={(e) => setBWinGas(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Summer Electricity (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bSumElec}
                    onChange={(e) => setBSumElec(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#33413d]">Summer Gas (৳)</span>
                  <input
                    type="number"
                    min={0}
                    value={bSumGas}
                    onChange={(e) => setBSumGas(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-lg"
                  />
                </label>
              </div>

              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm sm:text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-lg hover:bg-[#f4f6f5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBudgets}
                  className="ui-btn-primary flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-sm sm:text-xs rounded-lg disabled:opacity-60"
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

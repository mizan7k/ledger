import { format, parseISO } from 'date-fns';
import type { PaymentRecord, PropertyRecord, UnitRecord } from '../types';

export function formatBDT(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : showSign && safe > 0 ? '+' : '';
  const absFormatted = Math.abs(safe).toLocaleString('en-US');
  return `${sign}৳${absFormatted}`;
}

/** PDF-safe BDT formatter using standard ASCII characters supported by built-in PDF fonts. */
export function formatPdfBDT(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}BDT ${Math.abs(safe).toLocaleString('en-US')}`;
}

export function getCurrentBillingMonth(): string {
  return format(new Date(), 'yyyy-MM');
}

export function getTodayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function formatBillingMonth(ym: string): string {
  try {
    return format(parseISO(`${ym}-01`), 'MMMM yyyy');
  } catch {
    return ym;
  }
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'dd MMM yyyy');
  } catch {
    return iso;
  }
}

export function sumExtraFees(unit: UnitRecord): number {
  if (!unit.extraVariableFees || unit.extraVariableFees.length === 0) return 0;
  return unit.extraVariableFees.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

export function getUnitExpectedTotal(unit: UnitRecord): number {
  return (Number(unit.baseRent) || 0) + (Number(unit.utilityFee) || 0) + sumExtraFees(unit);
}

export function getUnitDefaultMarkup(unit: UnitRecord): number {
  return (Number(unit.baseRent) || 0) - (Number(unit.ownerBaseRent) || 0);
}

export function getUnitOwnerExpectedTotal(unit: UnitRecord): number {
  const ownerBase = Number(unit.ownerBaseRent) || 0;
  return ownerBase > 0 ? ownerBase : Number(unit.baseRent) || 0;
}

/**
 * Pay-Owner-First allocation rule:
 * Funds the unit's remaining owner-agreed share for the month first.
 * Any amount collected above the remaining owner share is manager markup.
 */
export function computeOwnerFirstAllocation(
  unit: UnitRecord | undefined,
  priorOwnerPaid: number,
  paidNow: number
): { ownerPayout: number; markup: number; ownerRemainingBefore: number } {
  const safePaid = Math.max(Number(paidNow) || 0, 0);
  if (!unit) {
    return { ownerPayout: safePaid, markup: 0, ownerRemainingBefore: safePaid };
  }
  const ownerTarget = getUnitOwnerExpectedTotal(unit);
  const ownerRemainingBefore = Math.max(ownerTarget - Math.max(Number(priorOwnerPaid) || 0, 0), 0);
  const ownerPayout = Math.min(safePaid, ownerRemainingBefore);
  const markup = safePaid - ownerPayout;
  return { ownerPayout, markup, ownerRemainingBefore };
}

export interface UnitMonthBalance {
  expected: number;
  paid: number;
  waived: number;
  settled: number;
  balance: number;
  ownerExpected: number;
  ownerPaid: number;
  ownerDue: number;
  ownerPayout: number;
  markup: number;
  state: 'paid' | 'partial' | 'unpaid';
  waiveReasons: string[];
  latestPayment: PaymentRecord | null;
}

export function computeUnitMonthBalance(
  unit: UnitRecord,
  unitMonthPayments: PaymentRecord[]
): UnitMonthBalance {
  const expected = getUnitExpectedTotal(unit);
  const ownerExpected = getUnitOwnerExpectedTotal(unit);
  const paid = unitMonthPayments.reduce((s, p) => s + (Number(p.tenantTotalPaid) || 0), 0);
  const waived = unitMonthPayments.reduce((s, p) => s + (Number(p.waivedAmount) || 0), 0);
  const ownerPayout = unitMonthPayments.reduce((s, p) => s + (Number(p.ownerPayoutAmount) || 0), 0);
  const markup = unitMonthPayments.reduce((s, p) => s + (Number(p.managerMarkup) || 0), 0);
  const settled = paid + waived;
  const balance = Math.max(expected - settled, 0);
  const state: 'paid' | 'partial' | 'unpaid' =
    expected > 0 && settled >= expected ? 'paid' : settled > 0 ? 'partial' : 'unpaid';
  // A unit-month fully settled via waiver carries zero remaining owner due
  const ownerDue =
    balance === 0 ? 0 : Math.max(ownerExpected - ownerPayout - waived, 0);
  const waiveReasons = unitMonthPayments
    .map((p) => (p.waiveReason || '').trim())
    .filter(Boolean);
  const latestPayment = unitMonthPayments
    .slice()
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''))[0] || null;
  return {
    expected,
    paid,
    waived,
    settled,
    balance,
    ownerExpected,
    ownerPaid: ownerPayout,
    ownerDue,
    ownerPayout,
    markup,
    state,
    waiveReasons,
    latestPayment,
  };
}

export interface ReceiptDueBreakdown {
  monthlyExpected: number;
  priorPaid: number;
  paidNow: number;
  waivedTotal: number;
  remainingDue: number;
}

/**
 * Computes chronological balance breakdown as of a specific payment receipt.
 * Matches the active markup visibility mode so zero markup leaks when hidden.
 */
export function computeReceiptDueBreakdown(
  unit: UnitRecord | undefined,
  payment: PaymentRecord,
  allPayments: PaymentRecord[],
  withoutMarkup = false
): ReceiptDueBreakdown {
  const unitMonthPays = allPayments
    .filter((p) => p.unitId === payment.unitId && p.billingMonth === payment.billingMonth)
    .sort((a, b) => {
      const dateCmp = (a.paymentDate || '').localeCompare(b.paymentDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.id || '').localeCompare(b.id || '');
    });

  const idx = unitMonthPays.findIndex((p) => p.id === payment.id);
  const priorPays = idx > 0 ? unitMonthPays.slice(0, idx) : [];

  const tenantExpected = unit ? getUnitExpectedTotal(unit) : Number(payment.expectedTotal) || 0;
  const tenantPriorPaid = priorPays.reduce((s, p) => s + (Number(p.tenantTotalPaid) || 0), 0);
  const priorWaived = priorPays.reduce((s, p) => s + (Number(p.waivedAmount) || 0), 0);
  const waivedNow = Number(payment.waivedAmount) || 0;
  const waivedTotal = priorWaived + waivedNow;
  const tenantPaidNow = Number(payment.tenantTotalPaid) || 0;
  const tenantRemainingDue = Math.max(
    tenantExpected - (tenantPriorPaid + tenantPaidNow + waivedTotal),
    0
  );

  if (!withoutMarkup) {
    return {
      monthlyExpected: tenantExpected,
      priorPaid: tenantPriorPaid,
      paidNow: tenantPaidNow,
      waivedTotal,
      remainingDue: tenantRemainingDue,
    };
  }

  const ownerExpected = unit ? getUnitOwnerExpectedTotal(unit) : Number(payment.ownerPayoutAmount) || 0;
  const ownerPriorPaid = priorPays.reduce((s, p) => s + (Number(p.ownerPayoutAmount) || 0), 0);
  const ownerPaidNow = Number(payment.ownerPayoutAmount) || 0;
  const ownerRemainingDue =
    tenantRemainingDue === 0
      ? 0
      : Math.max(ownerExpected - (ownerPriorPaid + ownerPaidNow + waivedTotal), 0);

  return {
    monthlyExpected: ownerExpected,
    priorPaid: ownerPriorPaid,
    paidNow: ownerPaidNow,
    waivedTotal,
    remainingDue: ownerRemainingDue,
  };
}

export function enumerateMonthsBetween(startYm: string, endYm: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(startYm) || !/^\d{4}-\d{2}$/.test(endYm)) return [];
  if (startYm > endYm) return [];
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  const result: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    result.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return result;
}

export interface OutstandingDueItem {
  key: string;
  unit: UnitRecord;
  propertyName: string;
  billingMonth: string;
  dueDay: number;
  dueState: 'past_due' | 'due_soon' | 'upcoming';
  expected: number;
  paid: number;
  waived: number;
  due: number;
  ownerExpected: number;
  ownerPaid: number;
  ownerDue: number;
  kind: 'partial' | 'unpaid';
  waiveReasons: string[];
  latestPayment: PaymentRecord | null;
}

/** Fresh portfolio baseline start month for unpaid due-payment tracking. */
export const DEFAULT_DUES_START_MONTH = '2026-12';

/**
 * Returns every open partial or unpaid balance from DEFAULT_DUES_START_MONTH
 * (December 2026) up through anchorMonth. Browsing earlier months never pulls
 * in later months' dues, and pre-baseline months only appear if a partial
 * payment record already exists for that unit-month.
 */
export function computeAllOutstandingDues(
  units: UnitRecord[],
  payments: PaymentRecord[],
  properties: PropertyRecord[],
  anchorMonth: string,
  propertyIdFilter = 'all'
): OutstandingDueItem[] {
  const scopedUnits = units.filter(
    (u) =>
      u.status === 'occupied' &&
      (propertyIdFilter === 'all' || u.propertyId === propertyIdFilter)
  );
  if (scopedUnits.length === 0) return [];

  const monthSet = new Set<string>();

  if (anchorMonth >= DEFAULT_DUES_START_MONTH) {
    enumerateMonthsBetween(DEFAULT_DUES_START_MONTH, anchorMonth).forEach((m) =>
      monthSet.add(m)
    );
  }

  // Keep any recorded billing month <= anchorMonth so pre-baseline partial payments are never hidden
  payments
    .map((p) => p.billingMonth)
    .filter((m) => /^\d{4}-\d{2}$/.test(m) && m <= anchorMonth)
    .forEach((m) => monthSet.add(m));

  const orderedMonths = Array.from(monthSet).sort();
  const items: OutstandingDueItem[] = [];

  for (const ym of orderedMonths) {
    for (const unit of scopedUnits) {
      const unitMonthPays = payments.filter((p) => p.unitId === unit.id && p.billingMonth === ym);
      const bal = computeUnitMonthBalance(unit, unitMonthPays);
      if (bal.balance <= 0) continue;

      // Fresh start from December 2026: ignore retroactive unpaid months before baseline unless partially paid
      if (ym < DEFAULT_DUES_START_MONTH && bal.state !== 'partial') continue;

      const prop = properties.find((p) => p.id === unit.propertyId);
      const dueDay = prop?.dueDay || 10;
      const dueState = getDueDateStatus(ym, dueDay);

      items.push({
        key: `${ym}:${unit.id}`,
        unit,
        propertyName: prop?.name || '',
        billingMonth: ym,
        dueDay,
        dueState,
        expected: bal.expected,
        paid: bal.paid,
        waived: bal.waived,
        due: bal.balance,
        ownerExpected: bal.ownerExpected,
        ownerPaid: bal.ownerPaid,
        ownerDue: bal.ownerDue,
        kind: bal.state === 'partial' ? 'partial' : 'unpaid',
        waiveReasons: bal.waiveReasons,
        latestPayment: bal.latestPayment,
      });
    }
  }

  return items.sort((a, b) => {
    const mCmp = a.billingMonth.localeCompare(b.billingMonth);
    if (mCmp !== 0) return mCmp;
    return b.due - a.due;
  });
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function generateReceiptNumber(prefix = 'RPM'): string {
  const ym = format(new Date(), 'yyMM');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${prefix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'REC'}-${ym}-${suffix}`;
}

export function interpolateSmsTemplate(
  template: string,
  vars: {
    tenant: string;
    unit: string;
    property: string;
    amount: string;
    dueDate: string;
    month: string;
  }
): string {
  return template
    .replaceAll('{tenant}', vars.tenant)
    .replaceAll('{unit}', vars.unit)
    .replaceAll('{property}', vars.property)
    .replaceAll('{amount}', vars.amount)
    .replaceAll('{dueDate}', vars.dueDate)
    .replaceAll('{month}', vars.month);
}

export function getLastNMonths(count: number, anchorMonth?: string): string[] {
  const base = anchorMonth ? parseISO(`${anchorMonth}-01`) : new Date();
  const months: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    months.push(format(d, 'yyyy-MM'));
  }
  return months;
}

export function getDueDateStatus(
  billingMonth: string,
  dueDay: number,
  todayISO = getTodayISO()
): 'past_due' | 'due_soon' | 'upcoming' {
  const dueStr = `${billingMonth}-${String(Math.min(Math.max(dueDay, 1), 28)).padStart(2, '0')}`;
  if (todayISO > dueStr) return 'past_due';
  const diffDays = Math.ceil(
    (parseISO(dueStr).getTime() - parseISO(todayISO).getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays <= 4) return 'due_soon';
  return 'upcoming';
}

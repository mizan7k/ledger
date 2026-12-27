import { format, parseISO } from 'date-fns';
import type { UnitRecord } from '../types';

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

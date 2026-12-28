export type UnitType = 'residential' | 'commercial';
export type UnitStatus = 'occupied' | 'vacant';
export type PaymentMethod = 'cash' | 'bank' | 'bkash' | 'nagad' | 'cheque';
export type PaymentStatus = 'paid' | 'partial' | 'overdue';
export type ExpenseCategory = 'Electricity' | 'Gas' | 'Maintenance' | 'Property Tax' | 'Water' | 'Security' | 'Other';
export type ExpenseStatus = 'paid' | 'pending';
export type SeasonTag = 'Winter' | 'Summer' | 'Regular';
export type UtilityType = 'electricity' | 'gas';
export type SmsCategory = 'due_soon' | 'late_rent' | 'payment_received' | 'custom';
export type SmsDeliveryStatus = 'sent' | 'failed' | 'not_configured' | 'queued';

export interface VariableFeeItem {
  id: string;
  label: string;
  amount: number;
}

export interface PropertyRecord {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  address?: string;
  ownerName?: string;
  ownerPhone?: string;
  dueDay: number;
  winterElectricityBudget?: number;
  winterGasBudget?: number;
  summerElectricityBudget?: number;
  summerGasBudget?: number;
  defaultResidentialNoticeMonths?: number;
  defaultCommercialNoticeMonths?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UnitRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  section: string;
  unitType: UnitType;
  unitLabel: string;
  tenantName?: string;
  tenantPhone?: string;
  businessName?: string;
  status: UnitStatus;
  baseRent: number;
  /** Agreed base rent payable to property owner (confidential: used to derive manager markup). */
  ownerBaseRent: number;
  utilityFee: number;
  extraVariableFees?: VariableFeeItem[];
  noticePeriodMonths: number;
  deedStartDate?: string;
  deedExpiryDate?: string;
  proposedNewRent?: number;
  advanceRequired?: number;
  advancePaid?: number;
  advancePaidDate?: string;
  advanceNote?: string;
  scheduleNote?: string;
  sortOrder?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId: string;
  billingMonth: string;
  paymentDate: string;
  receiptNumber: string;
  baseRentPaid: number;
  utilityPaid: number;
  extraFeePaid: number;
  /** Total amount actually paid by the tenant (printed on Tenant Receipt PDF). */
  tenantTotalPaid: number;
  /** Net amount reported and paid to the owner (printed on Owner Statement PDF). */
  ownerPayoutAmount: number;
  /** Confidential retained management markup = tenantTotalPaid - ownerPayoutAmount. */
  managerMarkup: number;
  expectedTotal: number;
  /** Optional rent amount waived under special consideration (settles balance without cash received). */
  waivedAmount?: number;
  waiveReason?: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  tenantNote?: string;
  internalNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  category: ExpenseCategory;
  seasonTag: SeasonTag;
  billingMonth: string;
  expenseDate: string;
  title: string;
  amount: number;
  vendor?: string;
  notes?: string;
  status?: ExpenseStatus;
  deductFromOwner?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeterRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  utilityType: UtilityType;
  groupLabel: string;
  meterLabel: string;
  meterNumber?: string;
  provider?: string;
  currentBalance: number;
  lowBalanceThreshold: number;
  connectedUnitIds: string[];
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeterRechargeRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  meterId: string;
  amount: number;
  rechargeDate: string;
  tokenRef?: string;
  notes?: string;
  createdAt?: unknown;
}

export interface SmsTemplateRecord {
  id: string;
  ownerId: string;
  name: string;
  category: SmsCategory;
  body: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SmsLogRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId?: string;
  recipientName: string;
  recipientPhone: string;
  message: string;
  status: SmsDeliveryStatus;
  providerResponse?: string;
  sentDate: string;
  createdAt?: unknown;
}

export interface OccupancySnapshotRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  billingMonth: string;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  occupancyRate: number;
  lostMonthlyRevenue: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettingsRecord {
  ownerId: string;
  managerName: string;
  managerPhone?: string;
  managerAddress?: string;
  portfolioTitle: string;
  currencySymbol?: string;
  receiptPrefix?: string;
  seededBaseline: boolean;
  pinHash?: string;
  pinSalt?: string;
  autoLockMinutes?: number;
  updatedAt?: unknown;
}

export type LeaseAgreementStatus = 'active' | 'archived';

export interface LeaseAgreementRecord {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId: string;
  agreementNumber: string;
  status: LeaseAgreementStatus;
  landlordName: string;
  landlordFatherName?: string;
  landlordNid?: string;
  landlordAddress?: string;
  tenantName: string;
  tenantFatherName?: string;
  tenantNid?: string;
  tenantPhone?: string;
  tenantAddress?: string;
  businessName?: string;
  stampNumber?: string;
  notaryDate?: string;
  notaryRef?: string;
  witness1?: string;
  witness2?: string;
  startDate?: string;
  expiryDate?: string;
  monthlyRent: number;
  utilityFee: number;
  noticePeriodMonths: number;
  advanceRequired?: number;
  advancePaid?: number;
  proposedNewRent?: number;
  clauses: string[];
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Strictly isolated PDF projections — guarantees markup fields can never
 * leak into tenant receipts or owner payout statements.
 */
export interface TenantReceiptProjection {
  receiptNumber: string;
  propertyName: string;
  propertyAddress: string;
  unitLabel: string;
  section: string;
  tenantName: string;
  businessName: string;
  billingMonthLabel: string;
  paymentDate: string;
  paymentMethod: string;
  dueDay: number;
  lineItems: Array<{ description: string; amount: number }>;
  totalPaid: number;
  waivedAmount?: number;
  waiveReason?: string;
  withoutMarkup?: boolean;
  balanceSummary?: {
    monthlyExpected: number;
    priorPaid: number;
    paidNow: number;
    waivedTotal: number;
    remainingDue: number;
  };
  tenantNote: string;
  issuerName: string;
  issuerPhone: string;
}

export interface OwnerStatementLine {
  unitLabel: string;
  section: string;
  tenantName: string;
  billingMonth: string;
  ownerAmount: number;
  tenantAmount?: number;
  markupAmount?: number;
  paymentDate: string;
  status: string;
}

export interface OwnerStatementDueItem {
  billingMonth: string;
  unitLabel: string;
  tenantName: string;
  kind: 'partial' | 'unpaid';
  dueState: 'past_due' | 'due_soon' | 'upcoming';
  ownerExpected: number;
  ownerPaid: number;
  ownerDue: number;
}

export interface OwnerStatementProjection {
  statementNumber: string;
  propertyName: string;
  propertyAddress: string;
  ownerName: string;
  periodLabel: string;
  deductionScopeLabel?: string;
  generatedDate: string;
  includeMarkup?: boolean;
  rows: OwnerStatementLine[];
  expenses: Array<{ date: string; category: string; title: string; amount: number }>;
  dueItems?: OwnerStatementDueItem[];
  totalOwnerDue?: number;
  grossOwnerRent: number;
  totalTenantCollected?: number;
  totalMarkup?: number;
  totalExpenses: number;
  netOwnerPayable: number;
  managerName: string;
  managerPhone: string;
}

export interface LeaseAgreementProjection {
  agreementNumber: string;
  propertyName: string;
  propertyAddress: string;
  ownerName: string;
  unitLabel: string;
  section: string;
  unitType: UnitType;
  tenantName: string;
  businessName: string;
  tenantPhone: string;
  dueDay: number;
  noticePeriodMonths: number;
  currentMonthlyRent: number;
  utilityFee: number;
  deedStartDate: string;
  deedExpiryDate: string;
  proposedNewRent: number;
  advanceRequired: number;
  advancePaid: number;
  advanceDue: number;
  scheduleNote: string;
  generatedDate: string;
}

export interface MonthlyReportProjection {
  reportTitle: string;
  portfolioName: string;
  periodLabel: string;
  generatedDate: string;
  propertyScopeLabel: string;
  totalExpectedRent: number;
  totalExpectedUtility: number;
  totalExpectedGross: number;
  totalCollected: number;
  collectionRate: number;
  totalExpenses: number;
  netIncome: number;
  winterProjectedNet: number;
  summerProjectedNet: number;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  occupancyRate: number;
  lostMonthlyRevenue: number;
  propertyBreakdown: Array<{
    name: string;
    units: number;
    occupied: number;
    expected: number;
    collected: number;
    expenses: number;
    net: number;
  }>;
  expenseBreakdown: Array<{
    category: string;
    title: string;
    date: string;
    season: string;
    amount: number;
  }>;
}

export type NavTab =
  | 'overview'
  | 'ledger'
  | 'units'
  | 'meters'
  | 'expenses'
  | 'documents'
  | 'sms'
  | 'settings';

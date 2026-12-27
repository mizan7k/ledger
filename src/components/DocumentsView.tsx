import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Download,
  FilePlus2,
  Pencil,
  Printer,
  RotateCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ExpenseRecord,
  LeaseAgreementRecord,
  PaymentRecord,
  PropertyRecord,
  UnitRecord,
  UserSettingsRecord,
} from '../types';
import {
  formatBDT,
  formatBillingMonth,
  formatShortDate,
  getTodayISO,
  getUnitExpectedTotal,
  sumExtraFees,
} from '../lib/format';
import {
  generateLeaseAgreementPDF,
  generateMonthlyReportPDF,
  generateOwnerStatementPDF,
  generateTenantReceiptPDF,
} from '../lib/pdfGenerator';
import {
  DEFAULT_CLAUSES_BN,
  DEFAULT_CLAUSES_EN,
  DOC_LABELS,
  formatDocAmount,
  formatDocDate,
  formatDocMonth,
  formatDocNum,
  translateCategory,
  translateMethod,
  type DocLanguage,
} from '../lib/docTranslations';
import { exportElementToA4PDF } from '../lib/domPdfExport';
import type { ToastMessage } from './Toast';
import { LeaseDeedModal } from './LeaseDeedModal';

type DocMode = 'tenant_receipt' | 'owner_statement' | 'lease_agreement' | 'monthly_report';
type DeductionMode = 'paid_deductible' | 'date_range' | 'manual' | 'none';

function getMonthLastDayISO(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return `${ym}-28`;
  const last = new Date(y, m, 0).getDate();
  return `${ym}-${String(last).padStart(2, '0')}`;
}

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  leaseAgreements: LeaseAgreementRecord[];
  settings: UserSettingsRecord | null;
  selectedPropertyId: string;
  selectedMonth: string;
  onSaveAgreement: (
    data: Omit<LeaseAgreementRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onArchiveAgreement: (agreement: LeaseAgreementRecord) => Promise<void>;
  onDeleteAgreement: (agreement: LeaseAgreementRecord) => void;
  onNotify?: (tone: ToastMessage['tone'], text: string) => void;
}

export function DocumentsView({
  properties,
  units,
  payments,
  expenses,
  leaseAgreements,
  settings,
  selectedPropertyId,
  selectedMonth,
  onSaveAgreement,
  onArchiveAgreement,
  onDeleteAgreement,
  onNotify,
}: Props) {
  const [docMode, setDocMode] = useState<DocMode>('tenant_receipt');
  const [docLang, setDocLang] = useState<DocLanguage>('en');
  const [exportingBnPdf, setExportingBnPdf] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  // Tenant Receipt Search & Filter
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptMonthFilter, setReceiptMonthFilter] = useState<'all' | string>('all');
  const [receiptPropFilter, setReceiptPropFilter] = useState<'all' | string>('all');
  const [selectedPaymentId, setSelectedPaymentId] = useState('');

  // Owner Statement Controls
  const [ownerPropId, setOwnerPropId] = useState(
    selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || ''
  );
  const [ownerSearch, setOwnerSearch] = useState('');
  const [deductionMode, setDeductionMode] = useState<DeductionMode>('paid_deductible');
  const [cutoffStart, setCutoffStart] = useState(`${selectedMonth}-01`);
  const [cutoffEnd, setCutoffEnd] = useState(() => {
    const today = getTodayISO();
    return today.startsWith(selectedMonth) ? today : getMonthLastDayISO(selectedMonth);
  });
  const [manualExpenseIds, setManualExpenseIds] = useState<string[]>([]);

  // Lease & Deed Agreement Records
  const [deedStatusTab, setDeedStatusTab] = useState<'active' | 'archived'>('active');
  const [deedSearch, setDeedSearch] = useState('');
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [deedModalOpen, setDeedModalOpen] = useState(false);
  const [editingDeed, setEditingDeed] = useState<LeaseAgreementRecord | null>(null);
  const [renewalMode, setRenewalMode] = useState(false);
  const [seedUnitForDeed, setSeedUnitForDeed] = useState<UnitRecord | null>(null);
  const [quickUnitId, setQuickUnitId] = useState('');

  useEffect(() => {
    setCutoffStart(`${selectedMonth}-01`);
    const today = getTodayISO();
    setCutoffEnd(today.startsWith(selectedMonth) ? today : getMonthLastDayISO(selectedMonth));
    setManualExpenseIds([]);
  }, [selectedMonth]);

  const L = DOC_LABELS[docLang];
  const isBn = docLang === 'bn';

  // Unique billing months available in payments
  const availablePaymentMonths = useMemo(() => {
    const set = new Set(payments.map((p) => p.billingMonth));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payments]);

  // Filtered Tenant Receipts (search by name, unit, business, or partial receipt #)
  const filteredReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return payments
      .filter((p) => receiptPropFilter === 'all' || p.propertyId === receiptPropFilter)
      .filter((p) => receiptMonthFilter === 'all' || p.billingMonth === receiptMonthFilter)
      .filter((p) => {
        if (!q) return true;
        const u = units.find((unit) => unit.id === p.unitId);
        const prop = properties.find((pr) => pr.id === p.propertyId);
        return (
          p.receiptNumber.toLowerCase().includes(q) ||
          (u?.tenantName || '').toLowerCase().includes(q) ||
          (u?.businessName || '').toLowerCase().includes(q) ||
          (u?.unitLabel || '').toLowerCase().includes(q) ||
          (prop?.name || '').toLowerCase().includes(q) ||
          p.billingMonth.includes(q)
        );
      })
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [payments, units, properties, receiptPropFilter, receiptMonthFilter, receiptSearch]);

  const activePayment =
    filteredReceipts.find((p) => p.id === selectedPaymentId) ||
    filteredReceipts[0] ||
    null;

  const activeOwnerProp =
    properties.find((p) => p.id === (ownerPropId || (selectedPropertyId !== 'all' ? selectedPropertyId : ''))) ||
    properties[0] ||
    null;

  const ownerMonthExpenses = useMemo(() => {
    if (!activeOwnerProp) return [];
    return expenses
      .filter((e) => e.propertyId === activeOwnerProp.id && e.billingMonth === selectedMonth)
      .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
  }, [activeOwnerProp, expenses, selectedMonth]);

  // Owner Payout Projection (strictly omits tenant gross & manager markup)
  const ownerProjection = useMemo(() => {
    const prop = activeOwnerProp;
    if (!prop) return null;

    let pPays = payments.filter((p) => p.propertyId === prop.id && p.billingMonth === selectedMonth);
    let pExps: ExpenseRecord[] = [];
    let deductionScopeLabel = isBn ? 'পরিশোধিত ও মালিক-কর্তনযোগ্য খরচ' : 'Paid & owner-deductible';

    if (deductionMode === 'paid_deductible') {
      pExps = ownerMonthExpenses.filter(
        (e) => e.status !== 'pending' && e.deductFromOwner !== false
      );
    } else if (deductionMode === 'date_range') {
      pPays = payments.filter(
        (p) =>
          p.propertyId === prop.id &&
          p.paymentDate >= cutoffStart &&
          p.paymentDate <= cutoffEnd
      );
      pExps = expenses
        .filter(
          (e) =>
            e.propertyId === prop.id &&
            e.expenseDate >= cutoffStart &&
            e.expenseDate <= cutoffEnd &&
            e.deductFromOwner !== false
        )
        .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
      deductionScopeLabel = isBn
        ? `অন্তর্বর্তী (${formatDocDate(cutoffStart, docLang)} – ${formatDocDate(cutoffEnd, docLang)})`
        : `Interim (${formatShortDate(cutoffStart)} – ${formatShortDate(cutoffEnd)})`;
    } else if (deductionMode === 'manual') {
      pExps = ownerMonthExpenses.filter((e) => manualExpenseIds.includes(e.id));
      deductionScopeLabel = isBn
        ? `নির্বাচিত খাত (${formatDocNum(pExps.length, docLang)}টি)`
        : `Selected items (${pExps.length})`;
    } else {
      pExps = [];
      deductionScopeLabel = isBn ? 'খরচ কর্তন নেই (শুধু ভাড়া)' : 'No expenses deducted (rent only)';
    }

    const q = ownerSearch.trim().toLowerCase();
    const visiblePays = q
      ? pPays.filter((p) => {
          const u = units.find((unit) => unit.id === p.unitId);
          return (
            (u?.tenantName || '').toLowerCase().includes(q) ||
            (u?.unitLabel || '').toLowerCase().includes(q) ||
            p.receiptNumber.toLowerCase().includes(q)
          );
        })
      : pPays;

    const grossOwnerRent = visiblePays.reduce((s, p) => s + p.ownerPayoutAmount, 0);
    const totalExpenses = pExps.reduce((s, e) => s + e.amount, 0);
    return {
      statementNumber: `OS-${prop.code}-${selectedMonth.replace('-', '')}`,
      propertyName: prop.name,
      propertyAddress: prop.address || '',
      ownerName: prop.ownerName || 'Property Owner',
      periodLabel:
        deductionMode === 'date_range'
          ? `${formatDocDate(cutoffStart, docLang)} – ${formatDocDate(cutoffEnd, docLang)}`
          : formatDocMonth(selectedMonth, docLang),
      deductionScopeLabel,
      generatedDate: getTodayISO(),
      rows: visiblePays.map((p) => {
        const u = units.find((unit) => unit.id === p.unitId);
        return {
          unitLabel: u?.unitLabel || p.unitId,
          section: u?.section || '',
          tenantName: u?.tenantName || '—',
          billingMonth: p.billingMonth,
          ownerAmount: p.ownerPayoutAmount,
          paymentDate: p.paymentDate,
          status: p.status,
        };
      }),
      expenses: pExps.map((e) => ({
        date: e.expenseDate,
        category: e.category,
        title: e.title,
        amount: e.amount,
      })),
      grossOwnerRent,
      totalExpenses,
      netOwnerPayable: grossOwnerRent - totalExpenses,
      managerName: settings?.managerName || 'Property Management',
      managerPhone: settings?.managerPhone || '',
    };
  }, [
    activeOwnerProp,
    ownerMonthExpenses,
    payments,
    expenses,
    units,
    selectedMonth,
    settings,
    deductionMode,
    cutoffStart,
    cutoffEnd,
    manualExpenseIds,
    ownerSearch,
    docLang,
    isBn,
  ]);

  // Lease Agreements filtered by Active/Archived & search
  const filteredAgreements = useMemo(() => {
    const q = deedSearch.trim().toLowerCase();
    return leaseAgreements
      .filter((a) => a.status === deedStatusTab)
      .filter((a) => selectedPropertyId === 'all' || a.propertyId === selectedPropertyId)
      .filter((a) => {
        if (!q) return true;
        const u = units.find((item) => item.id === a.unitId);
        return (
          a.agreementNumber.toLowerCase().includes(q) ||
          a.tenantName.toLowerCase().includes(q) ||
          (a.stampNumber || '').toLowerCase().includes(q) ||
          (u?.unitLabel || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [leaseAgreements, deedStatusTab, selectedPropertyId, deedSearch, units]);

  const activeAgreement =
    filteredAgreements.find((a) => a.id === selectedAgreementId) ||
    filteredAgreements[0] ||
    null;

  // Fallback quick-unit summary when no formal deed record exists yet
  const fallbackUnit =
    units.find((u) => u.id === quickUnitId) ||
    units.find((u) => (u.advanceRequired || 0) > 0) ||
    units[0] ||
    null;

  // Monthly Report Projection
  const reportProjection = useMemo(() => {
    const scopeProps =
      selectedPropertyId === 'all'
        ? properties
        : properties.filter((p) => p.id === selectedPropertyId);
    const scopeUnits =
      selectedPropertyId === 'all'
        ? units
        : units.filter((u) => u.propertyId === selectedPropertyId);
    const scopePays = payments.filter(
      (p) =>
        p.billingMonth === selectedMonth &&
        (selectedPropertyId === 'all' || p.propertyId === selectedPropertyId)
    );
    const scopeExps = expenses.filter(
      (e) =>
        e.billingMonth === selectedMonth &&
        (selectedPropertyId === 'all' || e.propertyId === selectedPropertyId)
    );

    const totalExpectedRent = scopeUnits.reduce((s, u) => s + u.baseRent, 0);
    const totalExpectedUtility = scopeUnits.reduce((s, u) => s + u.utilityFee + sumExtraFees(u), 0);
    const totalExpectedGross = totalExpectedRent + totalExpectedUtility;
    const totalCollected = scopePays.reduce((s, p) => s + p.tenantTotalPaid, 0);
    const totalExpenses = scopeExps.reduce((s, e) => s + e.amount, 0);
    const occupiedUnits = scopeUnits.filter((u) => u.status === 'occupied');
    const vacantUnits = scopeUnits.filter((u) => u.status === 'vacant');
    const lostMonthlyRevenue = vacantUnits.reduce((s, u) => s + getUnitExpectedTotal(u), 0);
    const winterBudget = scopeProps.reduce(
      (s, p) => s + (p.winterElectricityBudget || 0) + (p.winterGasBudget || 0),
      0
    );
    const summerBudget = scopeProps.reduce(
      (s, p) => s + (p.summerElectricityBudget || 0) + (p.summerGasBudget || 0),
      0
    );

    return {
      reportTitle: 'MONTHLY FINANCIAL REPORT',
      portfolioName: settings?.portfolioTitle || 'Property Portfolio Ledger',
      periodLabel: formatBillingMonth(selectedMonth),
      generatedDate: getTodayISO(),
      propertyScopeLabel:
        selectedPropertyId === 'all' ? 'All Portfolio Properties' : scopeProps[0]?.name || '',
      totalExpectedRent,
      totalExpectedUtility,
      totalExpectedGross,
      totalCollected,
      collectionRate: totalExpectedGross > 0 ? Math.min((totalCollected / totalExpectedGross) * 100, 100) : 0,
      totalExpenses,
      netIncome: totalCollected - totalExpenses,
      winterProjectedNet: totalExpectedGross - winterBudget,
      summerProjectedNet: totalExpectedGross - summerBudget,
      totalUnits: scopeUnits.length,
      occupiedUnits: occupiedUnits.length,
      vacantUnits: vacantUnits.length,
      occupancyRate: scopeUnits.length > 0 ? (occupiedUnits.length / scopeUnits.length) * 100 : 0,
      lostMonthlyRevenue,
      propertyBreakdown: scopeProps.map((p) => {
        const pu = units.filter((u) => u.propertyId === p.id);
        const pp = payments.filter((pay) => pay.propertyId === p.id && pay.billingMonth === selectedMonth);
        const pe = expenses.filter((ex) => ex.propertyId === p.id && ex.billingMonth === selectedMonth);
        const collected = pp.reduce((s, pay) => s + pay.tenantTotalPaid, 0);
        const exp = pe.reduce((s, ex) => s + ex.amount, 0);
        return {
          name: p.name,
          units: pu.length,
          occupied: pu.filter((u) => u.status === 'occupied').length,
          expected: pu.reduce((s, u) => s + getUnitExpectedTotal(u), 0),
          collected,
          expenses: exp,
          net: collected - exp,
        };
      }),
      expenseBreakdown: scopeExps.map((e) => ({
        category: e.category,
        title: e.title,
        date: e.expenseDate,
        season: e.seasonTag,
        amount: e.amount,
      })),
    };
  }, [properties, units, payments, expenses, selectedPropertyId, selectedMonth, settings]);

  function handleDownloadEnglishPDF() {
    if (docMode === 'tenant_receipt' && activePayment) {
      const unit = units.find((u) => u.id === activePayment.unitId);
      const prop = properties.find((p) => p.id === activePayment.propertyId);
      const lineItems = [
        { description: `Base Rent (${formatBillingMonth(activePayment.billingMonth)})`, amount: activePayment.baseRentPaid },
      ];
      if (activePayment.utilityPaid > 0) {
        lineItems.push({ description: 'Electricity / Utility Charge', amount: activePayment.utilityPaid });
      }
      if (activePayment.extraFeePaid > 0) {
        lineItems.push({ description: 'Additional / Adjustment Charges', amount: activePayment.extraFeePaid });
      }
      generateTenantReceiptPDF({
        receiptNumber: activePayment.receiptNumber,
        propertyName: prop?.name || 'Property',
        propertyAddress: prop?.address || '',
        unitLabel: unit?.unitLabel || '',
        section: unit?.section || '',
        tenantName: unit?.tenantName || 'Valued Tenant',
        businessName: unit?.businessName || '',
        billingMonthLabel: formatBillingMonth(activePayment.billingMonth),
        paymentDate: activePayment.paymentDate,
        paymentMethod: activePayment.paymentMethod,
        dueDay: prop?.dueDay || 10,
        lineItems,
        totalPaid: activePayment.tenantTotalPaid,
        tenantNote: activePayment.tenantNote || '',
        issuerName: settings?.managerName || 'Property Management',
        issuerPhone: settings?.managerPhone || '',
      });
      return;
    }

    if (docMode === 'owner_statement' && ownerProjection) {
      generateOwnerStatementPDF(ownerProjection);
      return;
    }

    if (docMode === 'lease_agreement') {
      if (activeAgreement) {
        const prop = properties.find((p) => p.id === activeAgreement.propertyId);
        const unit = units.find((u) => u.id === activeAgreement.unitId);
        const advReq = activeAgreement.advanceRequired || 0;
        const advPaid = activeAgreement.advancePaid || 0;
        generateLeaseAgreementPDF({
          agreementNumber: activeAgreement.agreementNumber,
          propertyName: prop?.name || 'Property',
          propertyAddress: prop?.address || '',
          ownerName: activeAgreement.landlordName,
          unitLabel: unit?.unitLabel || '',
          section: unit?.section || '',
          unitType: unit?.unitType || 'commercial',
          tenantName: activeAgreement.tenantName,
          businessName: activeAgreement.businessName || '',
          tenantPhone: activeAgreement.tenantPhone || '',
          dueDay: prop?.dueDay || 10,
          noticePeriodMonths: activeAgreement.noticePeriodMonths,
          currentMonthlyRent: activeAgreement.monthlyRent,
          utilityFee: activeAgreement.utilityFee,
          deedStartDate: activeAgreement.startDate || '',
          deedExpiryDate: activeAgreement.expiryDate || '',
          proposedNewRent: activeAgreement.proposedNewRent || 0,
          advanceRequired: advReq,
          advancePaid: advPaid,
          advanceDue: Math.max(advReq - advPaid, 0),
          scheduleNote: [
            activeAgreement.stampNumber ? `Stamp: ${activeAgreement.stampNumber}` : '',
            activeAgreement.notaryDate ? `Notary Date: ${activeAgreement.notaryDate}` : '',
            activeAgreement.notes || '',
          ].filter(Boolean).join(' | '),
          generatedDate: getTodayISO(),
        });
        return;
      }
      if (fallbackUnit) {
        const prop = properties.find((p) => p.id === fallbackUnit.propertyId);
        const advReq = fallbackUnit.advanceRequired || 0;
        const advPaid = fallbackUnit.advancePaid || 0;
        generateLeaseAgreementPDF({
          agreementNumber: `DEED-${prop?.code || 'PROP'}-${fallbackUnit.unitLabel.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`,
          propertyName: prop?.name || 'Property',
          propertyAddress: prop?.address || '',
          ownerName: prop?.ownerName || 'Property Owner',
          unitLabel: fallbackUnit.unitLabel,
          section: fallbackUnit.section,
          unitType: fallbackUnit.unitType,
          tenantName: fallbackUnit.tenantName || 'Tenant',
          businessName: fallbackUnit.businessName || '',
          tenantPhone: fallbackUnit.tenantPhone || '',
          dueDay: prop?.dueDay || 10,
          noticePeriodMonths: fallbackUnit.noticePeriodMonths,
          currentMonthlyRent: fallbackUnit.baseRent,
          utilityFee: fallbackUnit.utilityFee,
          deedStartDate: fallbackUnit.deedStartDate || '',
          deedExpiryDate: fallbackUnit.deedExpiryDate || '',
          proposedNewRent: fallbackUnit.proposedNewRent || 0,
          advanceRequired: advReq,
          advancePaid: advPaid,
          advanceDue: Math.max(advReq - advPaid, 0),
          scheduleNote: fallbackUnit.scheduleNote || '',
          generatedDate: getTodayISO(),
        });
      }
      return;
    }

    if (docMode === 'monthly_report') {
      generateMonthlyReportPDF(reportProjection);
    }
  }

  async function handleDownloadBanglaPDF() {
    if (!sheetRef.current || exportingBnPdf) return;
    setExportingBnPdf(true);
    try {
      let filename = `Document-BN-${selectedMonth}.pdf`;
      if (docMode === 'tenant_receipt' && activePayment) {
        filename = `Rent-Receipt-BN-${activePayment.receiptNumber}.pdf`;
      } else if (docMode === 'owner_statement' && ownerProjection) {
        filename = `Owner-Statement-BN-${ownerProjection.statementNumber}.pdf`;
      } else if (docMode === 'lease_agreement') {
        const ref = activeAgreement?.agreementNumber || fallbackUnit?.unitLabel || selectedMonth;
        filename = `Lease-Deed-BN-${ref.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
      } else if (docMode === 'monthly_report') {
        filename = `Monthly-Report-BN-${selectedMonth}.pdf`;
      }
      await exportElementToA4PDF(sheetRef.current, filename);
      onNotify?.('success', `Downloaded ${filename}`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error
          ? `Could not export Bangla PDF: ${err.message}`
          : 'Could not export Bangla PDF. Please try again.'
      );
    } finally {
      setExportingBnPdf(false);
    }
  }

  function openNewDeed(unit?: UnitRecord | null) {
    setEditingDeed(null);
    setRenewalMode(false);
    setSeedUnitForDeed(unit || null);
    setDeedModalOpen(true);
  }

  function openEditDeed(deed: LeaseAgreementRecord) {
    setEditingDeed(deed);
    setRenewalMode(false);
    setSeedUnitForDeed(null);
    setDeedModalOpen(true);
  }

  async function handleArchiveAndRenew(deed: LeaseAgreementRecord) {
    if (deed.status === 'active') {
      await onArchiveAgreement(deed);
    }
    setEditingDeed(deed);
    setRenewalMode(true);
    setSeedUnitForDeed(null);
    setDeedModalOpen(true);
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Doc Mode + Language Switch + Print / Download */}
      <div className="no-print bg-white border border-slate-300 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(
            [
              { id: 'tenant_receipt', label: 'Tenant Receipt' },
              { id: 'owner_statement', label: 'Owner Statement' },
              { id: 'lease_agreement', label: 'Lease & Deeds' },
              { id: 'monthly_report', label: 'Monthly Report' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDocMode(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                docMode === t.id
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* English / Bangla Switch */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => setDocLang('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                docLang === 'en' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setDocLang('bn')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap doc-bangla ${
                docLang === 'bn' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বাংলা
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>

          {isBn ? (
            <button
              type="button"
              onClick={handleDownloadBanglaPDF}
              disabled={
                exportingBnPdf ||
                (docMode === 'tenant_receipt' && !activePayment) ||
                (docMode === 'owner_statement' && !ownerProjection) ||
                (docMode === 'lease_agreement' && !activeAgreement && !fallbackUnit)
              }
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingBnPdf ? 'Creating PDF...' : 'Download Bangla PDF'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDownloadEnglishPDF}
              disabled={
                (docMode === 'tenant_receipt' && !activePayment) ||
                (docMode === 'owner_statement' && !ownerProjection) ||
                (docMode === 'lease_agreement' && !activeAgreement && !fallbackUnit)
              }
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
          )}
        </div>
      </div>

      {isBn && (
        <p className="no-print text-xs text-slate-700 bg-white border border-slate-300 rounded-md px-4 py-2">
          Click <strong>Download Bangla PDF</strong> to save an A4 PDF directly with crisp Bangla lettering. <strong>Print</strong> also works when opened in a standalone browser tab.
        </p>
      )}

      {/* Contextual Search & Filters */}
      <div className="no-print space-y-3 text-xs">
        {docMode === 'tenant_receipt' && (
          <div className="bg-white border border-slate-300 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Search tenant name, shop/unit, or receipt no..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </label>

              <select
                value={receiptPropFilter}
                onChange={(e) => setReceiptPropFilter(e.target.value)}
                aria-label="Filter receipts by property"
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="all">All Properties</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              <select
                value={receiptMonthFilter}
                onChange={(e) => setReceiptMonthFilter(e.target.value)}
                aria-label="Filter receipts by month"
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="all">All Months</option>
                {availablePaymentMonths.map((ym) => (
                  <option key={ym} value={ym}>{formatBillingMonth(ym)}</option>
                ))}
              </select>

              <span className="text-slate-500 ml-auto">
                {filteredReceipts.length} receipt{filteredReceipts.length === 1 ? '' : 's'} found
              </span>
            </div>

            {filteredReceipts.length > 0 && (
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-200">
                {filteredReceipts.slice(0, 30).map((p) => {
                  const u = units.find((unit) => unit.id === p.unitId);
                  const prop = properties.find((pr) => pr.id === p.propertyId);
                  const selected = activePayment?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPaymentId(p.id)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                        selected
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">
                        <strong className="font-semibold">{u?.tenantName || 'Tenant'}</strong>
                        <span className={selected ? 'text-slate-300' : 'text-slate-500'}>
                          {' '}· {u?.unitLabel} ({prop?.code || ''}) · {formatBillingMonth(p.billingMonth)}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums shrink-0 flex items-center gap-3">
                        <span className={selected ? 'text-slate-300' : 'text-slate-400'}>
                          {p.receiptNumber}
                        </span>
                        <span className="font-semibold">{formatBDT(p.tenantTotalPaid)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {docMode === 'owner_statement' && (
          <div className="bg-white border border-slate-300 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <span className="font-medium text-slate-700">Property:</span>
                <select
                  value={activeOwnerProp?.id || ''}
                  onChange={(e) => {
                    setOwnerPropId(e.target.value);
                    setManualExpenseIds([]);
                  }}
                  className="px-3 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>

              <label className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ownerSearch}
                  onChange={(e) => setOwnerSearch(e.target.value)}
                  placeholder="Filter by tenant or unit..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                {(
                  [
                    { id: 'paid_deductible', label: 'Paid & Deductible' },
                    { id: 'date_range', label: 'Custom Dates' },
                    { id: 'manual', label: 'Manual Pick' },
                    { id: 'none', label: 'No Deductions' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDeductionMode(mode.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      deductionMode === mode.id
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {deductionMode === 'date_range' && (
              <div className="flex flex-wrap items-center gap-3 bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5">
                <span className="text-slate-600 font-medium">Interim range:</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-600">From</span>
                  <input
                    type="date"
                    value={cutoffStart}
                    onChange={(e) => setCutoffStart(e.target.value)}
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-600">To</span>
                  <input
                    type="date"
                    value={cutoffEnd}
                    onChange={(e) => setCutoffEnd(e.target.value)}
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-900"
                  />
                </label>
                <span className="text-slate-500">
                  Shows rent collected and owner-deductible expenses strictly within these dates.
                </span>
              </div>
            )}

            {deductionMode === 'manual' && (
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-700">
                    Pick expenses to deduct ({manualExpenseIds.length} selected)
                  </span>
                  {ownerMonthExpenses.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setManualExpenseIds(
                          manualExpenseIds.length === ownerMonthExpenses.length
                            ? []
                            : ownerMonthExpenses.map((e) => e.id)
                        )
                      }
                      className="text-slate-700 hover:text-slate-900 underline underline-offset-2"
                    >
                      {manualExpenseIds.length === ownerMonthExpenses.length ? 'Clear all' : 'Select all'}
                    </button>
                  )}
                </div>
                {ownerMonthExpenses.length === 0 ? (
                  <p className="text-slate-500">No expenses logged for {formatBillingMonth(selectedMonth)}.</p>
                ) : (
                  <div className="divide-y divide-slate-200 max-h-44 overflow-y-auto bg-white border border-slate-200 rounded">
                    {ownerMonthExpenses.map((exp) => {
                      const checked = manualExpenseIds.includes(exp.id);
                      const isPending = exp.status === 'pending';
                      return (
                        <label
                          key={exp.id}
                          className="flex items-center justify-between gap-3 py-1.5 px-2.5 cursor-pointer hover:bg-slate-50"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setManualExpenseIds((prev) =>
                                  e.target.checked
                                    ? [...prev, exp.id]
                                    : prev.filter((id) => id !== exp.id)
                                )
                              }
                              className="rounded border-slate-300"
                            />
                            <span className="truncate text-slate-800">{exp.title}</span>
                            <span className="text-slate-400 shrink-0">
                              {formatShortDate(exp.expenseDate)} · {isPending ? 'Pending' : 'Paid'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 shrink-0">
                            {formatBDT(exp.amount)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {docMode === 'lease_agreement' && (
          <div className="bg-white border border-slate-300 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDeedStatusTab('active')}
                    className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                      deedStatusTab === 'active'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600'
                    }`}
                  >
                    Current Deeds ({leaseAgreements.filter((a) => a.status === 'active').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeedStatusTab('archived')}
                    className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                      deedStatusTab === 'archived'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600'
                    }`}
                  >
                    Archived History ({leaseAgreements.filter((a) => a.status === 'archived').length})
                  </button>
                </div>

                <label className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={deedSearch}
                    onChange={(e) => setDeedSearch(e.target.value)}
                    placeholder="Search tenant, unit, or stamp no..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => openNewDeed(fallbackUnit)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                New Deed Record
              </button>
            </div>

            {filteredAgreements.length > 0 ? (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md max-h-48 overflow-y-auto">
                {filteredAgreements.map((deed) => {
                  const u = units.find((item) => item.id === deed.unitId);
                  const prop = properties.find((p) => p.id === deed.propertyId);
                  const selected = activeAgreement?.id === deed.id;
                  return (
                    <div
                      key={deed.id}
                      onClick={() => setSelectedAgreementId(deed.id)}
                      className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold">{deed.tenantName}</span>
                        <span className={selected ? 'text-slate-300' : 'text-slate-500'}>
                          {' '}· {u?.unitLabel || 'Unit'} ({prop?.code || ''}) · {deed.agreementNumber}
                          {deed.stampNumber ? ` · Stamp ${deed.stampNumber}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditDeed(deed)}
                          title="Edit deed"
                          className={`p-1 rounded ${selected ? 'hover:bg-slate-700 text-slate-200' : 'hover:bg-slate-200 text-slate-600'}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {deed.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleArchiveAndRenew(deed)}
                              title="Archive & create renewed deed"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                                selected
                                  ? 'border-slate-600 text-slate-100 hover:bg-slate-700'
                                  : 'border-slate-300 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              <RotateCw className="w-3 h-3" />
                              Renew
                            </button>
                            <button
                              type="button"
                              onClick={() => onArchiveAgreement(deed)}
                              title="Move to Archived History"
                              className={`p-1 rounded ${selected ? 'hover:bg-slate-700 text-slate-200' : 'hover:bg-slate-200 text-slate-600'}`}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteAgreement(deed)}
                          title="Delete deed"
                          className={`p-1 rounded ${selected ? 'hover:bg-red-900 text-red-200' : 'hover:bg-red-50 text-red-700'}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 pt-1">
                <span>
                  No {deedStatusTab === 'active' ? 'current' : 'archived'} formal deed records yet.
                  {deedStatusTab === 'active' && ' Previewing quick unit summary below:'}
                </span>
                {deedStatusTab === 'active' && units.length > 0 && (
                  <select
                    value={fallbackUnit?.id || ''}
                    onChange={(e) => setQuickUnitId(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white text-slate-900"
                  >
                    {units.map((u) => {
                      const p = properties.find((pr) => pr.id === u.propertyId);
                      return (
                        <option key={u.id} value={u.id}>
                          {p?.name} · {u.unitLabel} — {u.tenantName || 'Vacant'}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Direct Edit Action Bar above Lease & Deed Preview */}
      {docMode === 'lease_agreement' && (activeAgreement || fallbackUnit) && (
        <div className="no-print max-w-4xl mx-auto bg-white border border-slate-300 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs text-slate-700">
            {activeAgreement ? (
              <>
                Previewing saved deed:{' '}
                <strong className="text-slate-950 font-mono">{activeAgreement.agreementNumber}</strong>
                <span className="text-slate-500">
                  {' '}· {activeAgreement.status === 'archived' ? 'Archived' : 'Active'}
                </span>
              </>
            ) : (
              <>
                Previewing unit summary:{' '}
                <strong className="text-slate-950">
                  {fallbackUnit?.unitLabel} — {fallbackUnit?.tenantName || 'Vacant'}
                </strong>
                <span className="text-slate-500"> · Not saved as a formal deed yet</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeAgreement ? (
              <>
                <button
                  type="button"
                  onClick={() => openEditDeed(activeAgreement)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit This Deed
                </button>
                {activeAgreement.status === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleArchiveAndRenew(activeAgreement)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Renew
                    </button>
                    <button
                      type="button"
                      onClick={() => onArchiveAgreement(activeAgreement)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </button>
                  </>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => openNewDeed(fallbackUnit)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit &amp; Save as Deed
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Ink-Saver B&W A4 Paper Preview */}
      <p className="no-print sm:hidden text-[11px] text-slate-500 text-center">
        Swipe sideways on the preview below to view the full A4 page.
      </p>
      <div className="print-scroll-wrap overflow-x-auto pb-1 -mx-1 px-1">
        <div
          ref={sheetRef}
          className={`print-sheet bg-white text-slate-950 border border-slate-400 rounded-lg p-6 sm:p-10 min-w-[680px] sm:min-w-0 max-w-4xl mx-auto shadow-sm ${
            isBn ? 'doc-bangla' : ''
          }`}
        >
        {/* 1. TENANT RECEIPT */}
        {docMode === 'tenant_receipt' && (
          activePayment ? (() => {
            const u = units.find((unit) => unit.id === activePayment.unitId);
            const p = properties.find((pr) => pr.id === activePayment.propertyId);
            return (
              <div className="space-y-7">
                <div className="border-t-4 border-b-2 border-slate-950 py-4 flex justify-between items-start gap-6">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-950 tracking-tight">{L.rentReceipt}</h2>
                    <p className="text-sm font-medium text-slate-700 mt-1">
                      {p?.name}{p?.address ? ` · ${p.address}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-sm text-slate-900 font-mono space-y-0.5 shrink-0">
                    <div><strong className="font-sans">{L.receiptNo}:</strong> <strong>{activePayment.receiptNumber}</strong></div>
                    <div><strong className="font-sans">{L.date}:</strong> {formatDocDate(activePayment.paymentDate, docLang)}</div>
                    <div><strong className="font-sans">{L.period}:</strong> {formatDocMonth(activePayment.billingMonth, docLang)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6 border border-slate-900 p-5 rounded-sm text-sm">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">{L.receivedFrom}</div>
                    <div className="text-base font-bold text-slate-950">{u?.tenantName || '—'}</div>
                    {u?.businessName && <div className="font-medium text-slate-800">{u.businessName}</div>}
                  </div>
                  <div className="space-y-1 border-l border-slate-400 pl-6">
                    <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">{L.premises}</div>
                    <div className="text-base font-bold text-slate-950">
                      {u?.unitLabel} — {u?.section}
                    </div>
                    <div className="font-medium text-slate-800">
                      <strong>{L.method}:</strong> {translateMethod(activePayment.paymentMethod, docLang)}
                    </div>
                  </div>
                </div>

                <table className="doc-table w-full text-[15px] border border-slate-900 border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-950 bg-white">
                      <th className="text-left px-4 py-3 text-sm font-bold text-slate-950 border-r border-slate-400">
                        {L.description}
                      </th>
                      <th className="text-right px-4 py-3 text-sm font-bold text-slate-950 w-44">
                        {L.amount}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-400">
                    <tr>
                      <td className="px-4 py-3.5 font-medium text-slate-950 border-r border-slate-400">
                        {L.baseRent} ({formatDocMonth(activePayment.billingMonth, docLang)})
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-slate-950">
                        {formatDocAmount(activePayment.baseRentPaid, docLang)}
                      </td>
                    </tr>
                    {activePayment.utilityPaid > 0 && (
                      <tr>
                        <td className="px-4 py-3.5 font-medium text-slate-950 border-r border-slate-400">
                          {L.utilityCharge}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-slate-950">
                          {formatDocAmount(activePayment.utilityPaid, docLang)}
                        </td>
                      </tr>
                    )}
                    {activePayment.extraFeePaid > 0 && (
                      <tr>
                        <td className="px-4 py-3.5 font-medium text-slate-950 border-r border-slate-400">
                          {L.extraCharge}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-slate-950">
                          {formatDocAmount(activePayment.extraFeePaid, docLang)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-950 bg-white">
                    <tr>
                      <td className="px-4 py-3.5 text-base font-bold text-slate-950 border-r border-slate-400">
                        {L.totalReceived}
                      </td>
                      <td className="px-4 py-3.5 text-right text-base font-mono font-bold tabular-nums text-slate-950">
                        {formatDocAmount(activePayment.tenantTotalPaid, docLang)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {activePayment.tenantNote && (
                  <p className="text-sm font-medium text-slate-900 border border-slate-400 rounded-sm px-4 py-2.5">
                    <strong>{L.note}:</strong> {activePayment.tenantNote}
                  </p>
                )}

                <div className="pt-16 grid grid-cols-2 gap-14 text-sm font-bold text-slate-950">
                  <div className="border-t border-slate-950 pt-2.5">{L.tenantSig}</div>
                  <div className="border-t border-slate-950 pt-2.5 text-right">
                    {L.authorizedSig}
                    {settings?.managerName ? ` (${settings.managerName})` : ''}
                  </div>
                </div>
              </div>
            );
          })() : (
            <p className="text-sm text-slate-600 text-center py-8">
              No matching payment receipts found. Try clearing your search or month filter.
            </p>
          )
        )}

        {/* 2. OWNER PAYOUT STATEMENT */}
        {docMode === 'owner_statement' && ownerProjection && (
          <div className="space-y-7">
            <div className="border-t-4 border-b-2 border-slate-950 py-4 flex justify-between items-start gap-6">
              <div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">{L.ownerStatement}</h2>
                <p className="text-sm font-medium text-slate-700 mt-1">
                  {ownerProjection.propertyName} · {ownerProjection.periodLabel}
                  {ownerProjection.deductionScopeLabel && ` · ${ownerProjection.deductionScopeLabel}`}
                </p>
              </div>
              <div className="text-right text-sm font-mono text-slate-950 space-y-0.5 shrink-0">
                <div><strong className="font-sans">{L.refNo}:</strong> <strong>{ownerProjection.statementNumber}</strong></div>
                <div><strong className="font-sans">{L.owner}:</strong> <strong>{ownerProjection.ownerName}</strong></div>
              </div>
            </div>

            <div className="grid grid-cols-3 border border-slate-900 rounded-sm divide-x divide-slate-900">
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">{L.totalOwnerRent}</div>
                <div className="text-xl font-mono font-bold text-slate-950 mt-1 tabular-nums">
                  {formatDocAmount(ownerProjection.grossOwnerRent, docLang)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">{L.deductedExpenses}</div>
                <div className="text-xl font-mono font-bold text-slate-950 mt-1 tabular-nums">
                  {formatDocAmount(ownerProjection.totalExpenses, docLang)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">{L.netPayable}</div>
                <div className="text-xl font-mono font-bold text-slate-950 mt-1 tabular-nums underline decoration-2 underline-offset-4">
                  {formatDocAmount(ownerProjection.netOwnerPayable, docLang)}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-950">{L.rentDetails}</h3>
              <table className="doc-table w-full text-sm border border-slate-900 border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-950 bg-white">
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.unit}</th>
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.tenant}</th>
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.date}</th>
                    <th className="text-right px-3.5 py-2.5 font-bold text-slate-950">{L.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-400">
                  {ownerProjection.rows.map((r, i) => (
                    <tr key={i}>
                      <td className="px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{r.unitLabel}</td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-950 border-r border-slate-400">{r.tenantName}</td>
                      <td className="px-3.5 py-2.5 text-slate-900 border-r border-slate-400 whitespace-nowrap">
                        {formatDocDate(r.paymentDate, docLang)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-950 whitespace-nowrap">
                        {formatDocAmount(r.ownerAmount, docLang)}
                      </td>
                    </tr>
                  ))}
                  {ownerProjection.rows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-4 text-center text-slate-600">{L.noPayments}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-950 bg-white">
                  <tr>
                    <td colSpan={3} className="px-3.5 py-2.5 text-right font-bold text-slate-950 border-r border-slate-400">
                      {L.totalOwnerRent}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-950 whitespace-nowrap">
                      {formatDocAmount(ownerProjection.grossOwnerRent, docLang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-950">{L.expenseDetails}</h3>
              <table className="doc-table w-full text-sm border border-slate-900 border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-950 bg-white">
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.date}</th>
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.category}</th>
                    <th className="text-left px-3.5 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.description}</th>
                    <th className="text-right px-3.5 py-2.5 font-bold text-slate-950">{L.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-400">
                  {ownerProjection.expenses.map((e, i) => (
                    <tr key={i}>
                      <td className="px-3.5 py-2.5 text-slate-900 border-r border-slate-400 whitespace-nowrap">
                        {formatDocDate(e.date, docLang)}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900 border-r border-slate-400 whitespace-nowrap">
                        {translateCategory(e.category, docLang)}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-950 border-r border-slate-400">{e.title}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-950 whitespace-nowrap">
                        {formatDocAmount(e.amount, docLang)}
                      </td>
                    </tr>
                  ))}
                  {ownerProjection.expenses.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-4 text-center text-slate-600">{L.noExpenses}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-950 bg-white">
                  <tr>
                    <td colSpan={3} className="px-3.5 py-2.5 text-right font-bold text-slate-950 border-r border-slate-400">
                      {L.deductedExpenses}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-950 whitespace-nowrap">
                      {formatDocAmount(ownerProjection.totalExpenses, docLang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="border-2 border-slate-950 px-5 py-3 flex items-center gap-8 text-base font-bold text-slate-950">
                <span>{L.netPayable}</span>
                <span className="font-mono tabular-nums text-lg">
                  {formatDocAmount(ownerProjection.netOwnerPayable, docLang)}
                </span>
              </div>
            </div>

            <div className="no-print text-xs text-slate-500">
              Confidential projection: shows strictly owner-agreed amounts minus selected property expenses. Your private markup is omitted.
            </div>
          </div>
        )}

        {/* 3. FULL NOTARIZED LEASE & DEED AGREEMENT */}
        {docMode === 'lease_agreement' && (() => {
          const deed = activeAgreement;
          const u = deed
            ? units.find((item) => item.id === deed.unitId)
            : fallbackUnit;
          const p = deed
            ? properties.find((pr) => pr.id === deed.propertyId)
            : properties.find((pr) => pr.id === fallbackUnit?.propertyId);

          if (!deed && !u) {
            return (
              <p className="text-sm text-slate-600 text-center py-8">
                Create a unit or a deed record first to generate a Lease Agreement.
              </p>
            );
          }

          const landlordName = deed?.landlordName || p?.ownerName || 'Property Owner';
          const tenantName = deed?.tenantName || u?.tenantName || '—';
          const monthlyRent = deed ? deed.monthlyRent : (u?.baseRent || 0);
          const utilityFee = deed ? deed.utilityFee : (u?.utilityFee || 0);
          const noticeMonths = deed ? deed.noticePeriodMonths : (u?.noticePeriodMonths ?? 0);
          const startDate = deed?.startDate || u?.deedStartDate || '';
          const expiryDate = deed?.expiryDate || u?.deedExpiryDate || '';
          const advReq = deed ? (deed.advanceRequired || 0) : (u?.advanceRequired || 0);
          const advPaid = deed ? (deed.advancePaid || 0) : (u?.advancePaid || 0);
          const proposedRent = deed ? (deed.proposedNewRent || 0) : (u?.proposedNewRent || 0);
          const clauses =
            deed && deed.clauses.length > 0
              ? deed.clauses
              : isBn
                ? DEFAULT_CLAUSES_BN
                : DEFAULT_CLAUSES_EN;

          return (
            <div className="space-y-6 text-sm">
              <div className="border-t-4 border-b-2 border-slate-950 py-4 flex justify-between items-start gap-6">
                <div>
                  <h2 className="text-2xl font-bold text-slate-950 tracking-tight">{L.leaseTitle}</h2>
                  <p className="text-sm font-medium text-slate-700 mt-1">
                    {p?.name} · {u?.unitLabel} ({u?.section})
                  </p>
                </div>
                <div className="text-right font-mono text-slate-950 space-y-0.5 shrink-0">
                  <div>
                    <strong className="font-sans">{L.agreementNo}:</strong>{' '}
                    <strong>{deed?.agreementNumber || `DEED-${p?.code || 'PROP'}`}</strong>
                  </div>
                  <div className="font-bold">
                    {deed?.status === 'archived' ? L.statusArchived : L.statusActive}
                  </div>
                </div>
              </div>

              {(deed?.stampNumber || deed?.notaryDate || deed?.notaryRef) && (
                <div className="border border-slate-900 rounded-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-xs font-bold text-slate-700 block uppercase">{L.stampNo}</span>
                    <strong className="font-mono text-slate-950">{deed.stampNumber || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-700 block uppercase">{L.notaryDate}</span>
                    <strong className="text-slate-950">{formatDocDate(deed.notaryDate || '', docLang)}</strong>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-700 block uppercase">{L.notaryRef}</span>
                    <strong className="text-slate-950">{deed.notaryRef || '—'}</strong>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-950">{L.partiesTitle}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-900 rounded-sm divide-y sm:divide-y-0 sm:divide-x divide-slate-900">
                  <div className="p-4 space-y-1">
                    <div className="font-bold text-slate-950 border-b border-slate-400 pb-1 mb-1.5">{L.landlord}</div>
                    <div className="font-bold text-base text-slate-950">{landlordName}</div>
                    {deed?.landlordFatherName && <div className="text-slate-900"><strong>{L.fatherName}:</strong> {deed.landlordFatherName}</div>}
                    {deed?.landlordNid && <div className="text-slate-900 font-mono"><strong className="font-sans">{L.nid}:</strong> {deed.landlordNid}</div>}
                    {(deed?.landlordAddress || p?.address) && (
                      <div className="text-slate-900"><strong>{L.address}:</strong> {deed?.landlordAddress || p?.address}</div>
                    )}
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="font-bold text-slate-950 border-b border-slate-400 pb-1 mb-1.5">{L.secondParty}</div>
                    <div className="font-bold text-base text-slate-950">{tenantName}</div>
                    {deed?.tenantFatherName && <div className="text-slate-900"><strong>{L.fatherName}:</strong> {deed.tenantFatherName}</div>}
                    {deed?.tenantNid && <div className="text-slate-900 font-mono"><strong className="font-sans">{L.nid}:</strong> {deed.tenantNid}</div>}
                    {(deed?.tenantPhone || u?.tenantPhone) && (
                      <div className="text-slate-900 font-mono"><strong className="font-sans">{L.phone}:</strong> {deed?.tenantPhone || u?.tenantPhone}</div>
                    )}
                    {(deed?.businessName || u?.businessName) && (
                      <div className="text-slate-900"><strong>{L.business}:</strong> {deed?.businessName || u?.businessName}</div>
                    )}
                    {deed?.tenantAddress && <div className="text-slate-900"><strong>{L.address}:</strong> {deed.tenantAddress}</div>}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-950">{L.termsTitle}</h3>
                <table className="doc-table w-full border border-slate-900 border-collapse text-sm">
                  <tbody className="divide-y divide-slate-400">
                    <tr>
                      <td className="px-4 py-2.5 font-bold text-slate-950 w-1/2 border-r border-slate-400">{L.monthlyRent}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-950">{formatDocAmount(monthlyRent, docLang)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.utilityFee}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-950">{formatDocAmount(utilityFee, docLang)}</td>
                    </tr>
                    <tr className="border-t-2 border-slate-950">
                      <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.totalMonthly}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-base text-slate-950">{formatDocAmount(monthlyRent + utilityFee, docLang)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.noticePeriod}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-950">{formatDocNum(noticeMonths, docLang)} {L.months}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.startDate}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-950">{startDate ? formatDocDate(startDate, docLang) : '—'}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.expiryDate}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-950">{expiryDate ? formatDocDate(expiryDate, docLang) : '—'}</td>
                    </tr>
                    {proposedRent > 0 && (
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.proposedRent}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-950">{formatDocAmount(proposedRent, docLang)}</td>
                      </tr>
                    )}
                    {(advReq > 0 || advPaid > 0) && (
                      <tr>
                        <td className="px-4 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.advanceDeposit}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-950">
                          {L.advancePaid}: {formatDocAmount(advPaid, docLang)}
                          {advReq > 0 && ` / ${formatDocAmount(advReq, docLang)} (${L.advanceDue}: ${formatDocAmount(Math.max(advReq - advPaid, 0), docLang)})`}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-950">{L.clausesTitle}</h3>
                <ol className="space-y-2 list-decimal pl-6 leading-relaxed text-slate-950 font-medium">
                  {clauses.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ol>
              </div>

              {deed?.notes && (
                <p className="border border-slate-900 rounded-sm p-3.5 text-slate-950 font-medium">
                  <strong>{L.note}:</strong> {deed.notes}
                </p>
              )}

              <div className="pt-14 grid grid-cols-2 gap-x-14 gap-y-14 text-sm font-bold text-slate-950">
                <div className="border-t border-slate-950 pt-2">
                  <div>{L.landlordSig}</div>
                  <div className="font-medium text-slate-800">{landlordName}</div>
                </div>
                <div className="border-t border-slate-950 pt-2 text-right">
                  <div>{L.tenantSig}</div>
                  <div className="font-medium text-slate-800">{tenantName}</div>
                </div>
                <div className="border-t border-slate-950 pt-2">
                  <div>{L.witness1}</div>
                  {deed?.witness1 && <div className="font-medium text-slate-800">{deed.witness1}</div>}
                </div>
                <div className="border-t border-slate-950 pt-2 text-right">
                  <div>{L.witness2}</div>
                  {deed?.witness2 && <div className="font-medium text-slate-800">{deed.witness2}</div>}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 4. MONTHLY FINANCIAL REPORT */}
        {docMode === 'monthly_report' && (
          <div className="space-y-7">
            <div className="border-t-4 border-b-2 border-slate-950 py-4">
              <h2 className="text-2xl font-bold text-slate-950 tracking-tight">{L.monthlyReport}</h2>
              <p className="text-sm font-medium text-slate-700 mt-1">
                {reportProjection.propertyScopeLabel} · {formatDocMonth(selectedMonth, docLang)}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-900 rounded-sm divide-x divide-y sm:divide-y-0 divide-slate-900">
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase">{L.grossExpected}</div>
                <div className="font-mono font-bold text-lg text-slate-950 mt-1 tabular-nums">
                  {formatDocAmount(reportProjection.totalExpectedGross, docLang)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase">
                  {L.collected} ({formatDocNum(reportProjection.collectionRate.toFixed(1), docLang)}%)
                </div>
                <div className="font-mono font-bold text-lg text-slate-950 mt-1 tabular-nums">
                  {formatDocAmount(reportProjection.totalCollected, docLang)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase">{L.totalExpenses}</div>
                <div className="font-mono font-bold text-lg text-slate-950 mt-1 tabular-nums">
                  {formatDocAmount(reportProjection.totalExpenses, docLang)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs font-bold text-slate-700 uppercase">{L.occupancy}</div>
                <div className="font-mono font-bold text-lg text-slate-950 mt-1 tabular-nums">
                  {formatDocNum(reportProjection.occupancyRate.toFixed(1), docLang)}%
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-base font-bold text-slate-950">{L.propertyBreakdown}</h3>
              <table className="doc-table w-full text-sm border border-slate-900 border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-950 bg-white">
                    <th className="text-left px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.property}</th>
                    <th className="text-right px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.units}</th>
                    <th className="text-right px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.expected}</th>
                    <th className="text-right px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.collected}</th>
                    <th className="text-right px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{L.totalExpenses}</th>
                    <th className="text-right px-3 py-2.5 font-bold text-slate-950">{L.net}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-400">
                  {reportProjection.propertyBreakdown.map((pb) => (
                    <tr key={pb.name}>
                      <td className="px-3 py-2.5 font-bold text-slate-950 border-r border-slate-400">{pb.name}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium border-r border-slate-400">{formatDocNum(pb.units, docLang)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium border-r border-slate-400">{formatDocAmount(pb.expected, docLang)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium border-r border-slate-400">{formatDocAmount(pb.collected, docLang)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium border-r border-slate-400">{formatDocAmount(pb.expenses, docLang)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-950">{formatDocAmount(pb.net, docLang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-sm text-slate-900 border-t border-slate-400 pt-3">
              <strong>{L.winterProjected}:</strong>{' '}
              <strong className="font-mono">{formatDocAmount(reportProjection.winterProjectedNet, docLang)}</strong>
              {' · '}
              <strong>{L.summerProjected}:</strong>{' '}
              <strong className="font-mono">{formatDocAmount(reportProjection.summerProjectedNet, docLang)}</strong>
              {' · '}
              <strong>{L.lostRevenue}:</strong>{' '}
              <strong className="font-mono">{formatDocAmount(reportProjection.lostMonthlyRevenue, docLang)}</strong>
            </p>
          </div>
        )}
        </div>
      </div>

      <LeaseDeedModal
        open={deedModalOpen}
        onClose={() => setDeedModalOpen(false)}
        properties={properties}
        units={units}
        editing={editingDeed}
        seedFromUnit={seedUnitForDeed}
        isRenewal={renewalMode}
        onSave={onSaveAgreement}
      />
    </div>
  );
}

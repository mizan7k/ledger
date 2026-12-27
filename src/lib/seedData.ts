import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { getCurrentBillingMonth, getTodayISO } from './format';

/**
 * Seeds the initial Royal Plaza Market & Millennium Market portfolio records
 * in small sequential Firestore batches so every batch stays well under
 * Firestore's per-request security-rule lookup limit and parent properties
 * exist before child units, meters, and expenses are written.
 */
export async function seedBaselinePortfolio(ownerId: string, managerName: string): Promise<void> {
  const billingMonth = getCurrentBillingMonth();
  const today = getTodayISO();

  const royalId = 'prop-royal-plaza';
  const millId = 'prop-millennium-market';

  const commitBatch = async (
    stepName: string,
    build: (batch: ReturnType<typeof writeBatch>, now: ReturnType<typeof serverTimestamp>) => void
  ) => {
    try {
      const batch = writeBatch(db);
      build(batch, serverTimestamp());
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, stepName);
    }
  };

  // Batch 1: Parent properties first (so subsequent security-rule ownership checks always find them)
  await commitBatch('properties', (batch, now) => {
    batch.set(doc(db, 'properties', royalId), {
      ownerId,
      name: 'Royal Plaza Market',
      code: 'RPM',
      address: 'Royal Plaza Market Complex',
      ownerName: 'Property Owner',
      ownerPhone: '',
      dueDay: 10,
      winterElectricityBudget: 9000,
      winterGasBudget: 6000,
      summerElectricityBudget: 12000,
      summerGasBudget: 5000,
      defaultResidentialNoticeMonths: 1,
      defaultCommercialNoticeMonths: 3,
      notes: 'Final payment due date is the 10th of each month. Residential: 1 month notice. Commercial: 3 months notice.',
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'properties', millId), {
      ownerId,
      name: 'Millennium Market',
      code: 'MM',
      address: 'Millennium Market (Shops 12 & 13)',
      ownerName: 'Property Owner',
      ownerPhone: '',
      dueDay: 10,
      winterElectricityBudget: 0,
      winterGasBudget: 0,
      summerElectricityBudget: 0,
      summerGasBudget: 0,
      defaultResidentialNoticeMonths: 1,
      defaultCommercialNoticeMonths: 3,
      notes: 'Current deed expires December 2028. Proposed renewal: 25,000/month with 500,000 advance deposit.',
      createdAt: now,
      updatedAt: now,
    });
  });

  // Batch 2: Residential Section — House at the Back (8 Units, Monthly Total: 46,000)
  const residentialUnits = [
    { id: 'rpm-res-1', label: 'Unit 1', rent: 4500 },
    { id: 'rpm-res-2', label: 'Unit 2', rent: 6500 },
    { id: 'rpm-res-3', label: 'Unit 3', rent: 6500 },
    { id: 'rpm-res-4', label: 'Unit 4', rent: 6500 },
    { id: 'rpm-res-5', label: 'Unit 5', rent: 4500 },
    { id: 'rpm-res-6', label: 'Unit 6', rent: 5000 },
    { id: 'rpm-res-7', label: 'Unit 7', rent: 6000 },
    { id: 'rpm-res-8', label: 'Unit 8', rent: 6500 },
  ];

  await commitBatch('units_residential', (batch, now) => {
    residentialUnits.forEach((u, idx) => {
      batch.set(doc(db, 'units', u.id), {
        ownerId,
        propertyId: royalId,
        section: 'House at the Back',
        unitType: 'residential',
        unitLabel: u.label,
        tenantName: `${u.label} Tenant`,
        tenantPhone: '',
        businessName: '',
        status: 'occupied',
        baseRent: u.rent,
        ownerBaseRent: u.rent,
        utilityFee: 0,
        extraVariableFees: [],
        noticePeriodMonths: 1,
        deedStartDate: '',
        deedExpiryDate: '',
        proposedNewRent: 0,
        advanceRequired: 0,
        advancePaid: 0,
        scheduleNote: '1 month leave notice policy. Due by the 10th of each month.',
        sortOrder: 10 + idx,
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  // Batch 3: Commercial Section — 1st Floor (Shops 1–10: 44,000 base + 500 electricity = 44,500)
  const floor1Shops = [
    { id: 'rpm-1f-1-2', label: 'Shops 1 & 2', tenant: 'Mubarok', biz: 'Furniture', rent: 10000, elec: 0 },
    { id: 'rpm-1f-3', label: 'Shop 3', tenant: 'Shiblu', biz: '', rent: 5000, elec: 0 },
    { id: 'rpm-1f-4', label: 'Shop 4', tenant: 'Rizbi', biz: '', rent: 5000, elec: 0 },
    { id: 'rpm-1f-5', label: 'Shop 5', tenant: 'Dulal', biz: '', rent: 4000, elec: 0 },
    { id: 'rpm-1f-6', label: 'Shop 6', tenant: 'Shop 6 Tenant', biz: '', rent: 1000, elec: 500 },
    { id: 'rpm-1f-7', label: 'Shop 7', tenant: 'Pichhi Mubarok', biz: '', rent: 4000, elec: 0 },
    { id: 'rpm-1f-8', label: 'Shop 8', tenant: 'Helal', biz: '', rent: 5000, elec: 0 },
    { id: 'rpm-1f-9', label: 'Shop 9', tenant: 'Monnan', biz: '', rent: 5000, elec: 0 },
    { id: 'rpm-1f-10', label: 'Shop 10', tenant: 'Liton', biz: '', rent: 5000, elec: 0 },
  ];

  await commitBatch('units_floor1', (batch, now) => {
    floor1Shops.forEach((s, idx) => {
      batch.set(doc(db, 'units', s.id), {
        ownerId,
        propertyId: royalId,
        section: '1st Floor Commercial',
        unitType: 'commercial',
        unitLabel: s.label,
        tenantName: s.tenant,
        tenantPhone: '',
        businessName: s.biz,
        status: 'occupied',
        baseRent: s.rent,
        ownerBaseRent: s.rent,
        utilityFee: s.elec,
        extraVariableFees: [],
        noticePeriodMonths: 3,
        deedStartDate: '',
        deedExpiryDate: '',
        proposedNewRent: 0,
        advanceRequired: 0,
        advancePaid: 0,
        scheduleNote: '3 month leave notice policy. Due by the 10th of each month.',
        sortOrder: 30 + idx,
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  // Batch 4: Commercial Section — 2nd Floor (Shops 11–18) + Millennium Market (Shops 12 & 13)
  const floor2Shops = [
    { id: 'rpm-2f-11', label: 'Shop 11', tenant: 'Bablu', biz: '', rent: 1500, elec: 200 },
    { id: 'rpm-2f-12', label: 'Shop 12', tenant: 'Helal', biz: 'Parts Ref', rent: 3000, elec: 0 },
    { id: 'rpm-2f-13-14', label: 'Shops 13 & 14', tenant: 'Aktar Sir', biz: '', rent: 4000, elec: 1000 },
    { id: 'rpm-2f-15', label: 'Shop 15', tenant: 'Fridge Repair Shop', biz: 'Fridge Repair', rent: 3000, elec: 1000 },
    { id: 'rpm-2f-16', label: 'Shop 16', tenant: 'Shimul', biz: 'Cosmetics', rent: 3000, elec: 1000 },
    { id: 'rpm-2f-17', label: 'Shop 17', tenant: 'Kobiraj', biz: '', rent: 2000, elec: 500 },
    { id: 'rpm-2f-18', label: 'Shop 18', tenant: 'Kawsar', biz: '', rent: 3000, elec: 800 },
  ];

  await commitBatch('units_floor2_and_mm', (batch, now) => {
    floor2Shops.forEach((s, idx) => {
      batch.set(doc(db, 'units', s.id), {
        ownerId,
        propertyId: royalId,
        section: '2nd Floor Commercial',
        unitType: 'commercial',
        unitLabel: s.label,
        tenantName: s.tenant,
        tenantPhone: '',
        businessName: s.biz,
        status: 'occupied',
        baseRent: s.rent,
        ownerBaseRent: s.rent,
        utilityFee: s.elec,
        extraVariableFees: [],
        noticePeriodMonths: 3,
        deedStartDate: '',
        deedExpiryDate: '',
        proposedNewRent: 0,
        advanceRequired: 0,
        advancePaid: 0,
        scheduleNote: '3 month leave notice policy. Due by the 10th of each month.',
        sortOrder: 60 + idx,
        createdAt: now,
        updatedAt: now,
      });
    });

    batch.set(doc(db, 'units', 'mm-shops-12-13'), {
      ownerId,
      propertyId: millId,
      section: 'Ground Floor Commercial',
      unitType: 'commercial',
      unitLabel: 'Shops 12 & 13',
      tenantName: 'Anam',
      tenantPhone: '',
      businessName: 'Millennium Market Shops 12 & 13',
      status: 'occupied',
      baseRent: 13000,
      ownerBaseRent: 13000,
      utilityFee: 0,
      extraVariableFees: [],
      noticePeriodMonths: 3,
      deedStartDate: '',
      deedExpiryDate: '2028-12-31',
      proposedNewRent: 25000,
      advanceRequired: 500000,
      advancePaid: 200000,
      scheduleNote:
        'January rent will be paid in February along with an extra 4,000 (Expected Feb Payment: 13k Jan + 13k Feb + 4k extra = 30,000 total). Remaining advance balance due: 300,000.',
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    });
  });

  // Batch 5: Prepaid Electricity Meters (3 House + 3 Shop) & Gas Meters (3 House)
  const meters = [
    {
      id: 'mtr-elec-house-1',
      utilityType: 'electricity',
      groupLabel: 'House at the Back',
      meterLabel: 'House Elec Meter 1',
      connectedUnitIds: ['rpm-res-1', 'rpm-res-2', 'rpm-res-3'],
    },
    {
      id: 'mtr-elec-house-2',
      utilityType: 'electricity',
      groupLabel: 'House at the Back',
      meterLabel: 'House Elec Meter 2',
      connectedUnitIds: ['rpm-res-4', 'rpm-res-5', 'rpm-res-6'],
    },
    {
      id: 'mtr-elec-house-3',
      utilityType: 'electricity',
      groupLabel: 'House at the Back',
      meterLabel: 'House Elec Meter 3',
      connectedUnitIds: ['rpm-res-7', 'rpm-res-8'],
    },
    {
      id: 'mtr-elec-shop-1',
      utilityType: 'electricity',
      groupLabel: 'Market Shops',
      meterLabel: 'Shop Elec Meter 1',
      connectedUnitIds: ['rpm-1f-1-2', 'rpm-1f-3', 'rpm-1f-4', 'rpm-1f-5', 'rpm-1f-6'],
    },
    {
      id: 'mtr-elec-shop-2',
      utilityType: 'electricity',
      groupLabel: 'Market Shops',
      meterLabel: 'Shop Elec Meter 2',
      connectedUnitIds: ['rpm-1f-7', 'rpm-1f-8', 'rpm-1f-9', 'rpm-1f-10', 'rpm-2f-11', 'rpm-2f-12'],
    },
    {
      id: 'mtr-elec-shop-3',
      utilityType: 'electricity',
      groupLabel: 'Market Shops',
      meterLabel: 'Shop Elec Meter 3',
      connectedUnitIds: ['rpm-2f-13-14', 'rpm-2f-15', 'rpm-2f-16', 'rpm-2f-17', 'rpm-2f-18'],
    },
    {
      id: 'mtr-gas-house-1',
      utilityType: 'gas',
      groupLabel: 'House at the Back',
      meterLabel: 'House Gas Meter 1',
      connectedUnitIds: ['rpm-res-1', 'rpm-res-2', 'rpm-res-3'],
    },
    {
      id: 'mtr-gas-house-2',
      utilityType: 'gas',
      groupLabel: 'House at the Back',
      meterLabel: 'House Gas Meter 2',
      connectedUnitIds: ['rpm-res-4', 'rpm-res-5', 'rpm-res-6'],
    },
    {
      id: 'mtr-gas-house-3',
      utilityType: 'gas',
      groupLabel: 'House at the Back',
      meterLabel: 'House Gas Meter 3',
      connectedUnitIds: ['rpm-res-7', 'rpm-res-8'],
    },
  ];

  await commitBatch('meters', (batch, now) => {
    meters.forEach((m) => {
      batch.set(doc(db, 'meters', m.id), {
        ownerId,
        propertyId: royalId,
        utilityType: m.utilityType,
        groupLabel: m.groupLabel,
        meterLabel: m.meterLabel,
        meterNumber: '',
        provider: m.utilityType === 'electricity' ? 'Prepaid Electric' : 'Prepaid Gas',
        currentBalance: 0,
        lowBalanceThreshold: 1000,
        connectedUnitIds: m.connectedUnitIds,
        notes: 'Update meter number, current balance, and unit connections as needed.',
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  // Batch 6: Baseline expenses, SMS templates, occupancy snapshots, and seeded flag
  await commitBatch('baseline_extras_and_settings', (batch, now) => {
    batch.set(doc(db, 'expenses', 'exp-baseline-elec'), {
      ownerId,
      propertyId: royalId,
      category: 'Electricity',
      seasonTag: 'Winter',
      billingMonth,
      expenseDate: today,
      title: 'Royal Plaza Monthly Electricity (Winter Baseline)',
      amount: 9000,
      vendor: 'Electricity Utility Board',
      notes: 'Winter baseline 9,000 (Summer benchmark: 12,000).',
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'expenses', 'exp-baseline-gas'), {
      ownerId,
      propertyId: royalId,
      category: 'Gas',
      seasonTag: 'Winter',
      billingMonth,
      expenseDate: today,
      title: 'Royal Plaza Monthly Gas (Winter Baseline)',
      amount: 6000,
      vendor: 'Gas Distribution',
      notes: 'Winter baseline 6,000 (Summer benchmark: 5,000).',
      createdAt: now,
      updatedAt: now,
    });

    const templates = [
      {
        id: 'tpl-due-soon',
        name: 'Due Date Reminder (Before 10th)',
        category: 'due_soon',
        body: 'Dear {tenant}, your rent for {unit} at {property} ({month}) of {amount} is due on {dueDate}. Please arrange payment on time. Thank you.',
      },
      {
        id: 'tpl-late-rent',
        name: 'Overdue Rent Notice (After 10th)',
        category: 'late_rent',
        body: 'Reminder: {tenant}, payment of {amount} for {unit} ({property}) for {month} is past the due date ({dueDate}). Kindly clear it urgently.',
      },
      {
        id: 'tpl-payment-received',
        name: 'Payment Received Confirmation',
        category: 'payment_received',
        body: 'Thank you {tenant}. We received {amount} for {unit} ({property}) for {month}. Your official rent receipt is ready.',
      },
    ];

    templates.forEach((t) => {
      batch.set(doc(db, 'smsTemplates', t.id), {
        ownerId,
        name: t.name,
        category: t.category,
        body: t.body,
        createdAt: now,
        updatedAt: now,
      });
    });

    batch.set(doc(db, 'occupancySnapshots', `snap-rpm-${billingMonth}`), {
      ownerId,
      propertyId: royalId,
      billingMonth,
      totalUnits: 24,
      occupiedUnits: 24,
      vacantUnits: 0,
      occupancyRate: 100,
      lostMonthlyRevenue: 0,
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'occupancySnapshots', `snap-mm-${billingMonth}`), {
      ownerId,
      propertyId: millId,
      billingMonth,
      totalUnits: 1,
      occupiedUnits: 1,
      vacantUnits: 0,
      occupancyRate: 100,
      lostMonthlyRevenue: 0,
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'settings', ownerId), {
      ownerId,
      managerName: managerName || 'Property Manager',
      managerPhone: '',
      managerAddress: '',
      portfolioTitle: 'Property Portfolio Ledger',
      currencySymbol: '৳',
      receiptPrefix: 'PPL',
      seededBaseline: true,
      updatedAt: now,
    });
  });
}

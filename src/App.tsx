import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Building2,
  FileText,
  Gauge,
  LayoutDashboard,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Receipt,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import type {
  ExpenseRecord,
  LeaseAgreementRecord,
  MeterRechargeRecord,
  MeterRecord,
  NavTab,
  OccupancySnapshotRecord,
  PaymentRecord,
  PropertyRecord,
  SmsLogRecord,
  SmsTemplateRecord,
  UnitRecord,
  UserSettingsRecord,
} from './types';
import {
  formatBDT,
  formatBillingMonth,
  getCurrentBillingMonth,
  getUnitExpectedTotal,
  makeSafeId,
} from './lib/format';
import { seedBaselinePortfolio } from './lib/seedData';
import { generatePinSalt, hashPin } from './lib/pinAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastStack, type ToastMessage } from './components/Toast';
import { ConfirmDeleteModal, type DeleteTarget } from './components/ConfirmDeleteModal';
import { MonthPicker } from './components/MonthPicker';
import { OverviewView } from './components/OverviewView';
import { RentLedgerView } from './components/RentLedgerView';
import { UnitsLeasesView } from './components/UnitsLeasesView';
import { MetersView } from './components/MetersView';
import { ExpensesView } from './components/ExpensesView';
import { DocumentsView } from './components/DocumentsView';
import { SmsCenterView } from './components/SmsCenterView';
import { SettingsView } from './components/SettingsView';
import { PaymentModal } from './components/PaymentModal';
import { PinLockScreen } from './components/PinLockScreen';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ledger', label: 'Rent Ledger', icon: Receipt },
  { id: 'units', label: 'Units & Leases', icon: Building2 },
  { id: 'meters', label: 'Prepaid Meters', icon: Gauge },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'documents', label: 'Documents & PDF', icon: FileText },
  { id: 'sms', label: 'SMS Reminders', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentBillingMonth());

  // Firestore collections
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [leaseAgreements, setLeaseAgreements] = useState<LeaseAgreementRecord[]>([]);
  const [meters, setMeters] = useState<MeterRecord[]>([]);
  const [recharges, setRecharges] = useState<MeterRechargeRecord[]>([]);
  const [templates, setTemplates] = useState<SmsTemplateRecord[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsLogRecord[]>([]);
  const [snapshots, setSnapshots] = useState<OccupancySnapshotRecord[]>([]);
  const [settings, setSettings] = useState<UserSettingsRecord | null>(null);

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInitialUnit, setPaymentInitialUnit] = useState<UnitRecord | null>(null);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);

  // Reusable delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Inactivity Auto-Lock & PIN state
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('ppl_locked') === '1';
    } catch {
      return false;
    }
  });
  const [lockReason, setLockReason] = useState<'inactivity' | 'manual'>('inactivity');

  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = makeSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Track user activity and auto-lock (or sign out if no PIN is configured) after inactivity timeout
  useEffect(() => {
    if (!authReady || !user || isLocked) return;
    const timeoutMs = (settings?.autoLockMinutes || 10) * 60 * 1000;
    const hasPin = Boolean(settings?.pinHash && settings?.pinSalt);

    const markActive = () => {
      try {
        window.sessionStorage.setItem('ppl_last_active', String(Date.now()));
      } catch {
        // Ignore storage errors
      }
    };

    // Check immediately if already past timeout (e.g. after refresh or sleeping tab)
    try {
      const stored = Number(window.sessionStorage.getItem('ppl_last_active') || 0);
      if (stored > 0 && Date.now() - stored >= timeoutMs) {
        if (hasPin) {
          setLockReason('inactivity');
          setIsLocked(true);
          window.sessionStorage.setItem('ppl_locked', '1');
        } else {
          window.sessionStorage.removeItem('ppl_last_active');
          signOut(auth);
        }
        return;
      }
    } catch {
      // Ignore storage errors
    }

    markActive();

    const events = ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'];
    let lastWrite = Date.now();
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastWrite > 5000) {
        lastWrite = now;
        markActive();
      }
    };

    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));

    const interval = window.setInterval(() => {
      try {
        const last = Number(window.sessionStorage.getItem('ppl_last_active') || Date.now());
        if (Date.now() - last >= timeoutMs) {
          if (hasPin) {
            setLockReason('inactivity');
            setIsLocked(true);
            window.sessionStorage.setItem('ppl_locked', '1');
          } else {
            window.sessionStorage.removeItem('ppl_last_active');
            signOut(auth);
          }
        }
      } catch {
        // Ignore storage errors
      }
    }, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      window.clearInterval(interval);
    };
  }, [authReady, user, isLocked, settings?.autoLockMinutes, settings?.pinHash, settings?.pinSalt]);

  const loadPortfolio = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const fetchList = async <T extends { id: string }>(colName: string, cap: number): Promise<T[]> => {
        try {
          const q = query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
          const snap = await getDocs(q);
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      };

      const fetchSettings = async (): Promise<UserSettingsRecord | null> => {
        try {
          const sSnap = await getDoc(doc(db, 'settings', uid));
          return sSnap.exists() ? (sSnap.data() as UserSettingsRecord) : null;
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `settings/${uid}`);
        }
      };

      const [
        propsData,
        unitsData,
        paysData,
        expsData,
        agreementsData,
        metersData,
        rechargesData,
        tplData,
        logsData,
        snapsData,
        settingsData,
      ] = await Promise.all([
        fetchList<PropertyRecord>('properties', 50),
        fetchList<UnitRecord>('units', 300),
        fetchList<PaymentRecord>('payments', 500),
        fetchList<ExpenseRecord>('expenses', 400),
        fetchList<LeaseAgreementRecord>('leaseAgreements', 200),
        fetchList<MeterRecord>('meters', 100),
        fetchList<MeterRechargeRecord>('meterRecharges', 300),
        fetchList<SmsTemplateRecord>('smsTemplates', 50),
        fetchList<SmsLogRecord>('smsLogs', 200),
        fetchList<OccupancySnapshotRecord>('occupancySnapshots', 200),
        fetchSettings(),
      ]);

      setProperties(propsData);
      setUnits(unitsData);
      setPayments(paysData);
      setExpenses(expsData);
      setLeaseAgreements(agreementsData);
      setMeters(metersData);
      setRecharges(rechargesData);
      setTemplates(tplData);
      setSmsLogs(logsData);
      setSnapshots(snapsData);
      setSettings(settingsData);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user?.uid) {
      loadPortfolio(user.uid);
    }
  }, [authReady, user?.uid, loadPortfolio]);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    try {
      window.sessionStorage.removeItem('ppl_locked');
      window.sessionStorage.removeItem('ppl_last_active');
    } catch {
      // Ignore storage errors
    }
    setIsLocked(false);
    await signOut(auth);
    setProperties([]);
    setUnits([]);
    setPayments([]);
    setExpenses([]);
    setLeaseAgreements([]);
    setMeters([]);
    setRecharges([]);
    setTemplates([]);
    setSmsLogs([]);
    setSnapshots([]);
    setSettings(null);
  }

  function handleManualLock() {
    setLockReason('manual');
    setIsLocked(true);
    try {
      window.sessionStorage.setItem('ppl_locked', '1');
    } catch {
      // Ignore storage errors
    }
  }

  function handleUnlock() {
    setIsLocked(false);
    try {
      window.sessionStorage.removeItem('ppl_locked');
      window.sessionStorage.setItem('ppl_last_active', String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  }

  async function handleSeedBaseline() {
    if (!user?.uid) return;
    setSeeding(true);
    try {
      await seedBaselinePortfolio(user.uid, user.displayName || 'Property Manager');
      await loadPortfolio(user.uid);
      notify('success', 'Initial properties loaded to your cloud database.');
    } catch (err) {
      let msg = 'Failed to load starter data. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string; path?: string };
          if (parsed.error) msg = `${parsed.path || 'Database'}: ${parsed.error}`;
        } catch {
          msg = err.message;
        }
      }
      notify('error', msg);
    } finally {
      setSeeding(false);
    }
  }

  // CRUD handlers
  async function handleSaveProperty(
    data: Omit<PropertyRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('prop');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'properties', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'properties', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', existingId ? 'Property updated.' : 'New property added.');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `properties/${id}`);
    }
  }

  async function handleSaveUnit(
    data: Omit<UnitRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('unit');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'units', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'units', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', existingId ? 'Unit updated.' : 'Unit added.');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `units/${id}`);
    }
  }

  async function handleToggleUnitStatus(unit: UnitRecord) {
    if (!user?.uid) return;
    const nextStatus = unit.status === 'occupied' ? 'vacant' : 'occupied';
    try {
      await updateDoc(doc(db, 'units', unit.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setUnits((prev) => prev.map((u) => (u.id === unit.id ? { ...u, status: nextStatus } : u)));
      notify('success', `${unit.unitLabel} marked ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `units/${unit.id}`);
    }
  }

  async function handleDeleteUnit(unit: UnitRecord) {
    if (!user?.uid) return;
    const propName = properties.find((p) => p.id === unit.propertyId)?.name || 'Property';
    setDeleteTarget({
      kind: 'unit',
      id: unit.id,
      title: `Remove ${unit.unitLabel}?`,
      description: 'This removes the unit record from your property roster. Past payment receipts are kept.',
      details: [
        { label: 'Property', value: propName },
        { label: 'Unit / Shop', value: unit.unitLabel },
        { label: 'Tenant', value: unit.tenantName || 'Vacant' },
        { label: 'Base Rent', value: formatBDT(unit.baseRent) },
      ],
    });
  }

  async function handleRecordSnapshot() {
    if (!user?.uid) return;
    const batch = writeBatch(db);
    const scopeProps =
      selectedPropertyId === 'all'
        ? properties
        : properties.filter((p) => p.id === selectedPropertyId);

    for (const p of scopeProps) {
      const pu = units.filter((u) => u.propertyId === p.id);
      const occ = pu.filter((u) => u.status === 'occupied');
      const vac = pu.filter((u) => u.status === 'vacant');
      const rate = pu.length > 0 ? Number(((occ.length / pu.length) * 100).toFixed(2)) : 0;
      const lost = vac.reduce((s, u) => s + getUnitExpectedTotal(u), 0);
      const snapId = `snap-${p.id}-${selectedMonth}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
      const existingSnap = snapshots.find((s) => s.id === snapId);
      if (existingSnap) {
        batch.update(doc(db, 'occupancySnapshots', snapId), {
          totalUnits: pu.length,
          occupiedUnits: occ.length,
          vacantUnits: vac.length,
          occupancyRate: rate,
          lostMonthlyRevenue: lost,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'occupancySnapshots', snapId), {
          ownerId: user.uid,
          propertyId: p.id,
          billingMonth: selectedMonth,
          totalUnits: pu.length,
          occupiedUnits: occ.length,
          vacantUnits: vac.length,
          occupancyRate: rate,
          lostMonthlyRevenue: lost,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
      await loadPortfolio(user.uid);
      notify('success', `Occupancy snapshot saved for ${selectedMonth}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'occupancySnapshots');
    }
  }

  async function handleSavePayment(
    data: Omit<PaymentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('pay');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'payments', id), {
          billingMonth: data.billingMonth,
          paymentDate: data.paymentDate,
          receiptNumber: data.receiptNumber,
          baseRentPaid: data.baseRentPaid,
          utilityPaid: data.utilityPaid,
          extraFeePaid: data.extraFeePaid,
          tenantTotalPaid: data.tenantTotalPaid,
          ownerPayoutAmount: data.ownerPayoutAmount,
          managerMarkup: data.managerMarkup,
          expectedTotal: data.expectedTotal,
          paymentMethod: data.paymentMethod,
          status: data.status,
          tenantNote: data.tenantNote || '',
          internalNote: data.internalNote || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'payments', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', existingId ? 'Payment updated.' : `Payment ${data.receiptNumber} recorded.`);
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `payments/${id}`);
    }
  }

  function handleDeletePayment(payment: PaymentRecord) {
    if (!user?.uid) return;
    const unit = units.find((u) => u.id === payment.unitId);
    setDeleteTarget({
      kind: 'payment',
      id: payment.id,
      title: 'Delete Payment Receipt?',
      description: 'Warning: deleting this receipt will remove the payment from the Rent Ledger, Overview totals, and Owner Statements.',
      details: [
        { label: 'Receipt #', value: payment.receiptNumber },
        { label: 'Tenant', value: unit?.tenantName || 'Unknown Tenant' },
        { label: 'Unit / Shop', value: unit?.unitLabel || 'Unit' },
        { label: 'Billing Month', value: formatBillingMonth(payment.billingMonth) },
        { label: 'Amount Paid', value: formatBDT(payment.tenantTotalPaid) },
      ],
    });
  }

  async function handleSaveExpense(
    data: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('exp');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'expenses', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'expenses', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', existingId ? 'Expense updated.' : 'Expense logged.');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `expenses/${id}`);
    }
  }

  async function handleDeleteExpense(expense: ExpenseRecord) {
    if (!user?.uid) return;
    const propName = properties.find((p) => p.id === expense.propertyId)?.name || 'Property';
    setDeleteTarget({
      kind: 'expense',
      id: expense.id,
      title: 'Delete Expense Entry?',
      description: 'This removes the bill from your monthly expense log and Owner Statement deductions.',
      details: [
        { label: 'Expense', value: expense.title },
        { label: 'Property', value: propName },
        { label: 'Billing Month', value: formatBillingMonth(expense.billingMonth) },
        { label: 'Amount', value: formatBDT(expense.amount) },
      ],
    });
  }

  async function handleToggleExpenseStatus(expense: ExpenseRecord) {
    if (!user?.uid) return;
    const nextStatus = expense.status === 'pending' ? 'paid' : 'pending';
    try {
      await updateDoc(doc(db, 'expenses', expense.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setExpenses((prev) =>
        prev.map((e) => (e.id === expense.id ? { ...e, status: nextStatus } : e))
      );
      notify('success', `"${expense.title}" marked ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.id}`);
    }
  }

  async function handleCopyExpensesFromMonth(
    fromMonth: string,
    toMonth: string,
    propertyScopeId: string
  ) {
    if (!user?.uid) return;
    const sources = expenses
      .filter((e) => propertyScopeId === 'all' || e.propertyId === propertyScopeId)
      .filter((e) => e.billingMonth === fromMonth);
    const existingKeys = new Set(
      expenses
        .filter((e) => e.billingMonth === toMonth)
        .map((e) => `${e.propertyId}::${e.title.trim().toLowerCase()}`)
    );
    const toCopy = sources.filter(
      (e) => !existingKeys.has(`${e.propertyId}::${e.title.trim().toLowerCase()}`)
    );

    if (toCopy.length === 0) {
      notify('info', 'All expenses from that month are already in this month.');
      return;
    }

    const [ty, tm] = toMonth.split('-').map(Number);
    const maxDay = new Date(ty, tm, 0).getDate();

    try {
      // Chunk into batches <= 8 docs to stay comfortably under Firestore's per-batch lookup cap
      for (let i = 0; i < toCopy.length; i += 8) {
        const batch = writeBatch(db);
        const chunk = toCopy.slice(i, i + 8);
        chunk.forEach((src) => {
          const id = makeSafeId('exp');
          const origDay = Number(src.expenseDate.split('-')[2]) || 1;
          const clampedDay = String(Math.min(origDay, maxDay)).padStart(2, '0');
          batch.set(doc(db, 'expenses', id), {
            ownerId: user.uid,
            propertyId: src.propertyId,
            category: src.category,
            seasonTag: src.seasonTag,
            billingMonth: toMonth,
            expenseDate: `${toMonth}-${clampedDay}`,
            title: src.title,
            amount: src.amount,
            vendor: src.vendor || '',
            notes: src.notes || '',
            status: 'pending',
            deductFromOwner: src.deductFromOwner !== false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      await loadPortfolio(user.uid);
      notify(
        'success',
        `Copied ${toCopy.length} bill${toCopy.length === 1 ? '' : 's'} as Pending drafts.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'expenses_copy');
    }
  }

  async function handleUpdatePropertyBudgets(
    propertyId: string,
    budgets: {
      winterElectricityBudget: number;
      winterGasBudget: number;
      summerElectricityBudget: number;
      summerGasBudget: number;
    }
  ) {
    if (!user?.uid) return;
    try {
      await updateDoc(doc(db, 'properties', propertyId), {
        ...budgets,
        updatedAt: serverTimestamp(),
      });
      await loadPortfolio(user.uid);
      notify('success', 'Utility reference estimates updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `properties/${propertyId}`);
    }
  }

  async function handleSaveMeter(
    data: Omit<MeterRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('mtr');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'meters', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'meters', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', existingId ? 'Meter updated.' : 'Prepaid meter added.');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `meters/${id}`);
    }
  }

  async function handleDeleteMeter(meter: MeterRecord) {
    if (!user?.uid) return;
    setDeleteTarget({
      kind: 'meter',
      id: meter.id,
      title: 'Delete Prepaid Meter?',
      description: 'This removes the meter record from Prepaid Meters. Recharge history remains stored.',
      details: [
        { label: 'Meter Label', value: meter.meterLabel },
        { label: 'Meter #', value: meter.meterNumber || '—' },
        { label: 'Current Balance', value: formatBDT(meter.currentBalance || 0) },
      ],
    });
  }

  async function handleRechargeMeter(
    meter: MeterRecord,
    amount: number,
    date: string,
    tokenRef: string,
    notes: string
  ) {
    if (!user?.uid) return;
    const rechargeId = makeSafeId('rch');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'meterRecharges', rechargeId), {
        ownerId: user.uid,
        propertyId: meter.propertyId,
        meterId: meter.id,
        amount,
        rechargeDate: date,
        tokenRef,
        notes,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'meters', meter.id), {
        currentBalance: (meter.currentBalance || 0) + amount,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await loadPortfolio(user.uid);
      notify('success', `Recharged ${meter.meterLabel} with ৳${amount.toLocaleString('en-US')}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `meterRecharges/${rechargeId}`);
    }
  }

  async function handleSaveTemplate(
    data: Omit<SmsTemplateRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('tpl');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'smsTemplates', id), {
          name: data.name,
          category: data.category,
          body: data.body,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'smsTemplates', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', 'SMS template saved.');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `smsTemplates/${id}`);
    }
  }

  async function handleDeleteTemplate(template: SmsTemplateRecord) {
    if (!user?.uid) return;
    setDeleteTarget({
      kind: 'template',
      id: template.id,
      title: 'Delete SMS Template?',
      description: 'This removes the saved message template from your SMS Reminders library.',
      details: [
        { label: 'Template Name', value: template.name },
        { label: 'Category', value: template.category },
      ],
    });
  }

  async function handleSaveAgreement(
    data: Omit<LeaseAgreementRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!user?.uid) return;
    const id = existingId || makeSafeId('deed');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'leaseAgreements', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'leaseAgreements', id), {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify(
        'success',
        existingId ? 'Lease deed updated.' : 'Notarized lease deed saved.'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        `leaseAgreements/${id}`
      );
    }
  }

  async function handleArchiveAgreement(agreement: LeaseAgreementRecord) {
    if (!user?.uid) return;
    try {
      await updateDoc(doc(db, 'leaseAgreements', agreement.id), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      });
      setLeaseAgreements((prev) =>
        prev.map((a) => (a.id === agreement.id ? { ...a, status: 'archived' } : a))
      );
      notify('success', `Deed "${agreement.agreementNumber}" moved to Archived History.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leaseAgreements/${agreement.id}`);
    }
  }

  function handleDeleteAgreement(agreement: LeaseAgreementRecord) {
    if (!user?.uid) return;
    const unit = units.find((u) => u.id === agreement.unitId);
    setDeleteTarget({
      kind: 'deed',
      id: agreement.id,
      title: 'Delete Lease Deed Record?',
      description: 'Warning: this permanently removes the notarized agreement record. Consider archiving instead to keep history.',
      details: [
        { label: 'Deed #', value: agreement.agreementNumber },
        { label: 'Unit / Shop', value: unit?.unitLabel || 'Unit' },
        { label: 'Tenant', value: agreement.tenantName },
        { label: 'Stamp #', value: agreement.stampNumber || '—' },
        { label: 'Status', value: agreement.status === 'archived' ? 'Archived' : 'Active' },
      ],
    });
  }

  async function handleConfirmDelete() {
    if (!user?.uid || !deleteTarget) return;
    setDeleting(true);
    const { kind, id } = deleteTarget;
    try {
      if (kind === 'payment') {
        await deleteDoc(doc(db, 'payments', id));
        setPayments((prev) => prev.filter((p) => p.id !== id));
        notify('success', 'Payment receipt deleted.');
      } else if (kind === 'unit') {
        await deleteDoc(doc(db, 'units', id));
        setUnits((prev) => prev.filter((u) => u.id !== id));
        notify('success', 'Unit removed from roster.');
      } else if (kind === 'expense') {
        await deleteDoc(doc(db, 'expenses', id));
        setExpenses((prev) => prev.filter((e) => e.id !== id));
        notify('success', 'Expense deleted.');
      } else if (kind === 'meter') {
        await deleteDoc(doc(db, 'meters', id));
        setMeters((prev) => prev.filter((m) => m.id !== id));
        notify('success', 'Meter deleted.');
      } else if (kind === 'template') {
        await deleteDoc(doc(db, 'smsTemplates', id));
        setTemplates((prev) => prev.filter((t) => t.id !== id));
        notify('success', 'SMS template deleted.');
      } else if (kind === 'deed') {
        await deleteDoc(doc(db, 'leaseAgreements', id));
        setLeaseAgreements((prev) => prev.filter((a) => a.id !== id));
        notify('success', 'Lease deed record deleted.');
      }
      setDeleteTarget(null);
    } catch (err) {
      const colMap: Record<DeleteTarget['kind'], string> = {
        payment: 'payments',
        unit: 'units',
        expense: 'expenses',
        meter: 'meters',
        template: 'smsTemplates',
        deed: 'leaseAgreements',
      };
      handleFirestoreError(err, OperationType.DELETE, `${colMap[kind]}/${id}`);
    } finally {
      setDeleting(false);
    }
  }

  async function handleLogSms(log: Omit<SmsLogRecord, 'id' | 'ownerId' | 'createdAt'>) {
    if (!user?.uid) return;
    const id = makeSafeId('sms');
    try {
      await setDoc(doc(db, 'smsLogs', id), {
        ownerId: user.uid,
        ...log,
        createdAt: serverTimestamp(),
      });
      setSmsLogs((prev) => [{ id, ownerId: user.uid, ...log }, ...prev]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `smsLogs/${id}`);
    }
  }

  async function handleSaveSettings(updates: Partial<UserSettingsRecord>) {
    if (!user?.uid) return;
    try {
      const merged = {
        ownerId: user.uid,
        managerName: updates.managerName || settings?.managerName || 'Property Manager',
        managerPhone: updates.managerPhone ?? settings?.managerPhone ?? '',
        managerAddress: updates.managerAddress ?? settings?.managerAddress ?? '',
        portfolioTitle:
          updates.portfolioTitle || settings?.portfolioTitle || 'Property Portfolio Ledger',
        currencySymbol: '৳',
        receiptPrefix: updates.receiptPrefix || settings?.receiptPrefix || 'PPL',
        seededBaseline: settings?.seededBaseline ?? properties.length > 0,
        updatedAt: serverTimestamp(),
      };
      if (settings) {
        await updateDoc(doc(db, 'settings', user.uid), {
          managerName: merged.managerName,
          managerPhone: merged.managerPhone,
          managerAddress: merged.managerAddress,
          portfolioTitle: merged.portfolioTitle,
          currencySymbol: merged.currencySymbol,
          receiptPrefix: merged.receiptPrefix,
          seededBaseline: merged.seededBaseline,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'settings', user.uid), merged);
      }
      await loadPortfolio(user.uid);
      notify('success', 'Settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${user.uid}`);
    }
  }

  async function handleSavePin(pin: string, autoLockMinutes: number) {
    if (!user?.uid) return;
    try {
      const salt = generatePinSalt();
      const hash = await hashPin(pin, salt);
      if (settings) {
        await updateDoc(doc(db, 'settings', user.uid), {
          pinHash: hash,
          pinSalt: salt,
          autoLockMinutes,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'settings', user.uid), {
          ownerId: user.uid,
          managerName: user.displayName || 'Property Manager',
          managerPhone: '',
          managerAddress: '',
          portfolioTitle: 'Property Portfolio Ledger',
          currencySymbol: '৳',
          receiptPrefix: 'PPL',
          seededBaseline: properties.length > 0,
          pinHash: hash,
          pinSalt: salt,
          autoLockMinutes,
          updatedAt: serverTimestamp(),
        });
      }
      await loadPortfolio(user.uid);
      notify('success', `Auto-lock PIN enabled (${autoLockMinutes} min timeout).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${user.uid}`);
    }
  }

  async function handleRemovePin() {
    if (!user?.uid || !settings) return;
    try {
      await updateDoc(doc(db, 'settings', user.uid), {
        pinHash: '',
        pinSalt: '',
        autoLockMinutes: 10,
        updatedAt: serverTimestamp(),
      });
      await loadPortfolio(user.uid);
      setIsLocked(false);
      notify('success', 'PIN lock removed. Inactive sessions will sign out automatically.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `settings/${user.uid}`);
    }
  }

  function openPaymentModal(unit?: UnitRecord | null, edit?: PaymentRecord | null) {
    setPaymentInitialUnit(unit || null);
    setEditingPayment(edit || null);
    setPaymentModalOpen(true);
  }

  // Loading auth gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#edf1f5] flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Connecting to cloud ledger...</div>
      </div>
    );
  }

  // Unauthenticated Entry View (one-time cloud connection required by database rules)
  if (!user) {
    return (
      <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
        {/* Left / Top Photo Panel */}
        <div className="relative h-56 sm:h-72 lg:h-auto lg:col-span-6 xl:col-span-7 overflow-hidden bg-slate-900">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/Ali_Amjad_s_Clock__1164__2b849638.jpg`}
            alt="Ali Amjad's Clock tower"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/50 via-transparent to-slate-950/35" />
          <div className="relative z-10 h-full flex flex-col justify-between p-6 lg:p-10 xl:p-12 text-white">
            <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight drop-shadow-sm">
              <Building2 className="w-5 h-5" />
              <span>Property Portfolio Ledger</span>
            </div>
          </div>
        </div>

        {/* Right Minimal Connect Column */}
        <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center p-8 sm:p-12 lg:p-16 bg-white">
          <div className="w-full max-w-sm mx-auto space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                Property Portfolio Ledger
              </h1>
              <p className="text-sm text-slate-500">
                Connect your Google account once on this device to load your cloud database.
              </p>
            </div>

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 active:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{signingIn ? 'Connecting...' : 'Continue with Google'}</span>
            </button>
          </div>
        </div>

        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </div>
    );
  }

  // Locked screen gate when PIN is set and session is locked
  if (isLocked && settings?.pinHash && settings?.pinSalt) {
    return (
      <>
        <PinLockScreen
          portfolioTitle={settings.portfolioTitle || 'Property Portfolio Ledger'}
          autoLockMinutes={settings.autoLockMinutes || 10}
          pinHash={settings.pinHash}
          pinSalt={settings.pinSalt}
          reason={lockReason}
          onUnlock={handleUnlock}
          onSignOut={handleSignOut}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const needsSeed = !loadingData && properties.length === 0 && !settings?.seededBaseline;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#edf1f5] flex">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-300 sticky top-0 h-screen">
          <div className="px-5 py-5 border-b border-slate-300">
            <div className="text-sm font-bold text-slate-900 leading-snug truncate">
              {settings?.portfolioTitle || 'Property Portfolio'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 truncate">
              {properties.length} {properties.length === 1 ? 'property' : 'properties'} · {units.length} units
            </div>
          </div>
          <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-slate-300 text-xs text-slate-500 space-y-2.5">
            <div>
              <div className="font-medium text-slate-800 truncate">{user.displayName || 'Manager'}</div>
              <div className="truncate">{user.email}</div>
            </div>
            {settings?.pinHash && settings?.pinSalt && (
              <button
                type="button"
                onClick={handleManualLock}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock Now
              </button>
            )}
          </div>
        </aside>

        {/* Mobile "More" Slide-Up Bottom Sheet */}
        {mobileNavOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative z-10 bg-white rounded-t-2xl border-t border-slate-300 shadow-2xl pb-safe max-h-[85dvh] overflow-y-auto">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-1" />
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {settings?.portfolioTitle || 'Property Portfolio'}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 block mb-1.5">Property Filter</span>
                  <select
                    value={selectedPropertyId}
                    onChange={(e) => {
                      setSelectedPropertyId(e.target.value);
                      setMobileNavOpen(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    <option value="all">All Properties</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {NAV_ITEMS.filter((n) => ['meters', 'expenses', 'sms', 'settings'].includes(n.id)).map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`min-h-[52px] flex items-center gap-2.5 px-3.5 py-3 text-sm rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {settings?.pinHash && settings?.pinSalt && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      handleManualLock();
                    }}
                    className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <Lock className="w-4 h-4" />
                    Lock App Now
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-300 px-3 sm:px-4 lg:px-6 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-slate-400 hidden sm:inline text-sm">Portfolio</span>
              <span className="text-slate-300 hidden sm:inline text-sm">/</span>
              <h1 className="font-semibold text-sm sm:text-base text-slate-900 truncate whitespace-nowrap">
                {activeNav.label}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <select
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
                aria-label="Filter property"
                className="hidden sm:block px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800 max-w-[180px]"
              >
                <option value="all">All Properties</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <MonthPicker value={selectedMonth} onChange={setSelectedMonth} />
              {properties.length > 0 && (
                <button
                  type="button"
                  onClick={() => openPaymentModal()}
                  aria-label="Record Payment"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden md:inline">Record Payment</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 p-3 sm:p-4 lg:p-6 pb-24 lg:pb-6 max-w-[1400px] w-full mx-auto">
            {loadingData ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="bg-white border border-slate-300 rounded-lg p-5 h-24 animate-pulse" />
                ))}
              </div>
            ) : needsSeed ? (
              <div className="max-w-xl mx-auto mt-10 bg-white border border-slate-300 rounded-lg p-8 space-y-5">
                <h2 className="text-lg font-bold text-slate-900">
                  Start Your Property Portfolio
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Load your initial records for Royal Plaza Market and Millennium Market with one click—or add new properties anytime later from <strong>Units &amp; Leases</strong>.
                </p>
                <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded p-3.5 space-y-1">
                  <div>Starter data: 2 properties · 25 units · 9 prepaid meters</div>
                  <div>Base Rent: ৳122,500 · Utilities: ৳5,000 · Gross: ৳127,500</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedBaseline}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
                  >
                    {seeding ? 'Loading Starter Data...' : 'Load Initial Properties'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <OverviewView
                    properties={properties}
                    units={units}
                    payments={payments}
                    expenses={expenses}
                    snapshots={snapshots}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onNavigate={setActiveTab}
                    onQuickPay={(unit) => openPaymentModal(unit)}
                  />
                )}
                {activeTab === 'ledger' && (
                  <RentLedgerView
                    properties={properties}
                    units={units}
                    payments={payments}
                    settings={settings}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onAddPayment={(unit) => openPaymentModal(unit)}
                    onEditPayment={(payment) => openPaymentModal(null, payment)}
                    onDeletePayment={handleDeletePayment}
                  />
                )}
                {activeTab === 'units' && (
                  <UnitsLeasesView
                    properties={properties}
                    units={units}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onSaveProperty={handleSaveProperty}
                    onSaveUnit={handleSaveUnit}
                    onDeleteUnit={handleDeleteUnit}
                    onToggleUnitStatus={handleToggleUnitStatus}
                    onRecordSnapshot={handleRecordSnapshot}
                  />
                )}
                {activeTab === 'meters' && (
                  <MetersView
                    properties={properties}
                    units={units}
                    meters={meters}
                    recharges={recharges}
                    selectedPropertyId={selectedPropertyId}
                    onSaveMeter={handleSaveMeter}
                    onDeleteMeter={handleDeleteMeter}
                    onRechargeMeter={handleRechargeMeter}
                  />
                )}
                {activeTab === 'expenses' && (
                  <ExpensesView
                    properties={properties}
                    expenses={expenses}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onSaveExpense={handleSaveExpense}
                    onDeleteExpense={handleDeleteExpense}
                    onToggleExpenseStatus={handleToggleExpenseStatus}
                    onCopyFromMonth={handleCopyExpensesFromMonth}
                    onUpdatePropertyBudgets={handleUpdatePropertyBudgets}
                  />
                )}
                {activeTab === 'documents' && (
                  <DocumentsView
                    properties={properties}
                    units={units}
                    payments={payments}
                    expenses={expenses}
                    leaseAgreements={leaseAgreements}
                    settings={settings}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onSaveAgreement={handleSaveAgreement}
                    onArchiveAgreement={handleArchiveAgreement}
                    onDeleteAgreement={handleDeleteAgreement}
                    onNotify={notify}
                  />
                )}
                {activeTab === 'sms' && (
                  <SmsCenterView
                    properties={properties}
                    units={units}
                    payments={payments}
                    templates={templates}
                    smsLogs={smsLogs}
                    selectedPropertyId={selectedPropertyId}
                    selectedMonth={selectedMonth}
                    onSaveTemplate={handleSaveTemplate}
                    onDeleteTemplate={handleDeleteTemplate}
                    onLogSms={handleLogSms}
                    onNotify={notify}
                  />
                )}
                {activeTab === 'settings' && (
                  <SettingsView
                    settings={settings}
                    userEmail={user.email || ''}
                    onSaveSettings={handleSaveSettings}
                    onSavePin={handleSavePin}
                    onRemovePin={handleRemovePin}
                    onSignOut={handleSignOut}
                  />
                )}
              </>
            )}
          </main>
        </div>

        <PaymentModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          properties={properties}
          units={units}
          selectedMonth={selectedMonth}
          receiptPrefix={settings?.receiptPrefix || 'RPM'}
          initialUnit={paymentInitialUnit}
          editingPayment={editingPayment}
          onSave={handleSavePayment}
        />

        <ConfirmDeleteModal
          target={deleteTarget}
          deleting={deleting}
          onCancel={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          onConfirm={handleConfirmDelete}
        />

        {/* Fixed Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="no-print fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-300 pb-safe"
        >
          <div className="grid grid-cols-5 h-16">
            {(
              [
                { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                { id: 'ledger', label: 'Ledger', icon: Receipt },
                { id: 'units', label: 'Units', icon: Building2 },
                { id: 'documents', label: 'Docs', icon: FileText },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                    active ? 'text-slate-950 font-semibold' : 'text-slate-500 font-medium'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : ''}`} />
                  <span className="text-[11px] leading-none">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="More sections"
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                ['meters', 'expenses', 'sms', 'settings'].includes(activeTab) || mobileNavOpen
                  ? 'text-slate-950 font-semibold'
                  : 'text-slate-500 font-medium'
              }`}
            >
              <MoreHorizontal className="w-5 h-5" />
              <span className="text-[11px] leading-none">More</span>
            </button>
          </div>
        </nav>

        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        />
      </div>
    </ErrorBoundary>
  );
}

import { useState, type FormEvent } from 'react';
import { Lock, LogOut, RefreshCw } from 'lucide-react';
import type { UserSettingsRecord } from '../types';

interface Props {
  settings: UserSettingsRecord | null;
  userEmail: string;
  onSaveSettings: (updates: Partial<UserSettingsRecord>) => Promise<void>;
  onSavePin: (pin: string, autoLockMinutes: number) => Promise<void>;
  onRemovePin: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  settings,
  userEmail,
  onSaveSettings,
  onSavePin,
  onRemovePin,
  onSignOut,
}: Props) {
  const [managerName, setManagerName] = useState(settings?.managerName || 'Property Manager');
  const [managerPhone, setManagerPhone] = useState(settings?.managerPhone || '');
  const [managerAddress, setManagerAddress] = useState(settings?.managerAddress || '');
  const [portfolioTitle, setPortfolioTitle] = useState(
    settings?.portfolioTitle || 'Property Portfolio Ledger'
  );
  const [receiptPrefix, setReceiptPrefix] = useState(settings?.receiptPrefix || 'PPL');
  const [saving, setSaving] = useState(false);

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(settings?.autoLockMinutes || 10);
  const [pinError, setPinError] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const hasPin = Boolean(settings?.pinHash && settings?.pinSalt);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        managerName: managerName.trim() || 'Property Manager',
        managerPhone: managerPhone.trim(),
        managerAddress: managerAddress.trim(),
        portfolioTitle: portfolioTitle.trim() || 'Property Portfolio Ledger',
        receiptPrefix: receiptPrefix.trim().toUpperCase() || 'PPL',
        currencySymbol: '৳',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handlePinSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = newPin.replace(/\D/g, '');
    if (cleaned.length < 4 || cleaned.length > 12) {
      setPinError('PIN must be 4 to 12 digits.');
      return;
    }
    if (cleaned !== confirmPin.replace(/\D/g, '')) {
      setPinError('PIN entries do not match.');
      return;
    }
    setPinError('');
    setSavingPin(true);
    try {
      await onSavePin(cleaned, Math.min(Math.max(Number(autoLockMinutes) || 10, 1), 120));
      setNewPin('');
      setConfirmPin('');
    } finally {
      setSavingPin(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-slate-900">Portfolio &amp; Receipt Details</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Rename your portfolio anytime as you add more buildings. These details print on PDF receipts, owner statements, and monthly reports.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Portfolio Title</span>
              <input
                type="text"
                value={portfolioTitle}
                onChange={(e) => setPortfolioTitle(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Manager / Authorized Name</span>
              <input
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Manager Contact Phone</span>
              <input
                type="text"
                value={managerPhone}
                onChange={(e) => setManagerPhone(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Receipt Prefix</span>
              <input
                type="text"
                value={receiptPrefix}
                onChange={(e) => setReceiptPrefix(e.target.value)}
                maxLength={12}
                className="mt-1 w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Office Address</span>
              <input
                type="text"
                value={managerAddress}
                onChange={(e) => setManagerAddress(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </label>
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
              Save Settings
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-700" />
              Auto-Lock &amp; Quick PIN
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasPin
                ? `Active — locks automatically after ${settings?.autoLockMinutes || 10} minutes of inactivity. Your PIN is stored securely hashed in Firestore.`
                : 'Set a 4–12 digit PIN to automatically lock your dashboard after 10 minutes of inactivity.'}
            </p>
          </div>
          {hasPin && (
            <span className="text-xs font-medium text-emerald-700 shrink-0">Enabled</span>
          )}
        </div>

        <form onSubmit={handlePinSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">
              {hasPin ? 'New PIN' : 'Create PIN'}
            </span>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={12}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 6 digits"
              className="mt-1 w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Confirm PIN</span>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={12}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Repeat PIN"
              className="mt-1 w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Auto-Lock (minutes)</span>
            <input
              type="number"
              min={1}
              max={120}
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
            />
          </label>

          {pinError && (
            <p className="sm:col-span-3 text-xs text-red-700">{pinError}</p>
          )}

          <div className="sm:col-span-3 flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={savingPin}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
            >
              {savingPin ? 'Saving PIN...' : hasPin ? 'Update PIN' : 'Enable PIN Lock'}
            </button>
            {hasPin && (
              <button
                type="button"
                onClick={onRemovePin}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Remove PIN
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Cloud Account</h3>
          <p className="text-xs text-slate-500 mt-0.5">Signed in as {userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </section>
    </div>
  );
}

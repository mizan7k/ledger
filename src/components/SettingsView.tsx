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
    <div className="max-w-3xl space-y-6 animate-fade-in">
      <section className="ui-card p-5">
        <h3 className="text-sm font-semibold font-display text-[#0f1a17]">Portfolio &amp; Receipt Details</h3>
        <p className="text-xs text-[#6a7c76] mt-0.5">
          Rename your portfolio anytime as you add more buildings. These details print on PDF receipts, owner statements, and monthly reports.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#33413d]">Portfolio Title</span>
              <input
                type="text"
                value={portfolioTitle}
                onChange={(e) => setPortfolioTitle(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#33413d]">Manager / Authorized Name</span>
              <input
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#33413d]">Manager Contact Phone</span>
              <input
                type="text"
                value={managerPhone}
                onChange={(e) => setManagerPhone(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#33413d]">Receipt Prefix</span>
              <input
                type="text"
                value={receiptPrefix}
                onChange={(e) => setReceiptPrefix(e.target.value)}
                maxLength={12}
                className="mt-1 w-full px-3 py-2 text-sm font-mono uppercase border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#33413d]">Office Address</span>
              <input
                type="text"
                value={managerAddress}
                onChange={(e) => setManagerAddress(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
            </label>
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium ui-btn-primary rounded-md disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
              Save Settings
            </button>
          </div>
        </form>
      </section>

      <section className="ui-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold font-display text-[#0f1a17] flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] inline-flex items-center justify-center shrink-0">
                <Lock className="w-3.5 h-3.5 text-[#065f46]" />
              </span>
              Auto-Lock &amp; Quick PIN
            </h3>
            <p className="text-xs text-[#6a7c76] mt-1">
              {hasPin
                ? `Active — locks automatically after ${settings?.autoLockMinutes || 10} minutes of inactivity. Your PIN is stored securely hashed in Firestore.`
                : 'Set a 4–12 digit PIN to automatically lock your dashboard after 10 minutes of inactivity.'}
            </p>
          </div>
          {hasPin && (
            <span className="text-xs font-semibold text-[#065f46] bg-[#ecfdf5] border border-[#a7f3d0] px-2.5 py-0.5 rounded-full shrink-0">
              Enabled
            </span>
          )}
        </div>

        <form onSubmit={handlePinSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-medium text-[#33413d]">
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
              className="mt-1 w-full px-3 py-2 text-sm font-mono tracking-widest border border-[#dce4e0] rounded-md text-[#0f1a17]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#33413d]">Confirm PIN</span>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={12}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Repeat PIN"
              className="mt-1 w-full px-3 py-2 text-sm font-mono tracking-widest border border-[#dce4e0] rounded-md text-[#0f1a17]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#33413d]">Auto-Lock (minutes)</span>
            <input
              type="number"
              min={1}
              max={120}
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#dce4e0] rounded-md text-[#0f1a17]"
            />
          </label>

          {pinError && (
            <p className="sm:col-span-3 text-xs text-[#b91c1c] font-medium">{pinError}</p>
          )}

          <div className="sm:col-span-3 flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={savingPin}
              className="px-4 py-2 text-xs font-medium ui-btn-primary rounded-md disabled:opacity-60"
            >
              {savingPin ? 'Saving PIN...' : hasPin ? 'Update PIN' : 'Enable PIN Lock'}
            </button>
            {hasPin && (
              <button
                type="button"
                onClick={onRemovePin}
                className="px-3.5 py-2 text-xs font-medium text-[#52635e] bg-[#f8faf9] border border-[#dce4e0] rounded-md hover:bg-[#edf1ef] transition-colors"
              >
                Remove PIN
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="ui-card p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold font-display text-[#0f1a17]">Cloud Account</h3>
          <p className="text-xs text-[#6a7c76] mt-0.5">Signed in as {userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#b91c1c] bg-red-50/60 border border-red-200 rounded-md hover:bg-red-50 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </section>
    </div>
  );
}

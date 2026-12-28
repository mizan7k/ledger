import { useState, type FormEvent } from 'react';
import { Building2, Lock, ShieldCheck } from 'lucide-react';
import { verifyPin } from '../lib/pinAuth';

const HERO_IMAGE_SRC = `${import.meta.env.BASE_URL}assets/aistudio/Ali_Amjad_s_Clock__1164__2b849638.jpg`;

interface Props {
  portfolioTitle: string;
  autoLockMinutes?: number;
  pinHash: string;
  pinSalt: string;
  reason?: 'inactivity' | 'manual';
  onUnlock: () => void;
  onSignOut: () => Promise<void>;
}

export function PinLockScreen({
  portfolioTitle,
  autoLockMinutes = 10,
  pinHash,
  pinSalt,
  reason = 'inactivity',
  onUnlock,
  onSignOut,
}: Props) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;
    setChecking(true);
    setError('');
    try {
      const ok = await verifyPin(pin, pinHash, pinSalt);
      if (ok) {
        setPin('');
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#f4f6f5]">
      {/* Left / Top Architectural Photo Panel */}
      <div className="relative h-56 sm:h-72 lg:h-auto lg:col-span-6 xl:col-span-7 overflow-hidden bg-[#063629]">
        <img
          src={HERO_IMAGE_SRC}
          alt="Ali Amjad's Clock tower"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05291f]/85 via-[#063629]/35 to-[#063629]/55" />
        <div className="relative z-10 h-full flex flex-col justify-between p-6 lg:p-10 xl:p-12 text-white">
          <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
            <span className="w-8 h-8 rounded-lg bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center">
              <Building2 className="w-4 h-4 text-emerald-100" />
            </span>
            <span className="truncate">{portfolioTitle}</span>
          </div>
          <div className="hidden lg:block max-w-md space-y-2">
            <p className="text-xl font-semibold leading-snug text-white">
              Your private property ledger is safely locked.
            </p>
            <p className="text-sm text-emerald-100/85">
              Enter your numeric PIN to resume rent tracking, due balances, and statements.
            </p>
          </div>
        </div>
      </div>

      {/* Right PIN Unlock Column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center p-6 sm:p-12 lg:p-16 bg-[#f4f6f5]">
        <div
          className={`w-full max-w-sm mx-auto bg-white border border-[#dce4e0] rounded-xl p-7 sm:p-8 shadow-sm space-y-6 animate-panel-settle ${
            error ? 'animate-shake' : ''
          }`}
        >
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0f1a17]">
              Enter PIN
            </h1>
            <p className="text-sm text-[#52635e]">
              {reason === 'inactivity'
                ? `Locked after ${autoLockMinutes} minutes of inactivity.`
                : 'Workspace locked for your privacy.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="sr-only">Enter PIN</span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoFocus
                maxLength={12}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, ''));
                  if (error) setError('');
                }}
                placeholder="••••••"
                className="w-full px-4 py-3 text-center text-xl font-mono tracking-[0.4em] bg-[#f8faf9] border border-[#dce4e0] rounded-lg text-[#0f1a17]"
              />
            </label>

            {error && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 text-center">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={checking || pin.length < 4}
              className="w-full min-h-[46px] px-4 py-3 text-sm font-semibold rounded-lg ui-btn-primary disabled:opacity-50"
            >
              {checking ? 'Checking...' : 'Unlock Workspace'}
            </button>
          </form>

          <div className="pt-3 border-t border-[#eef2f0] flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#52635e]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              PIN protected
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="text-[#52635e] hover:text-[#0f1a17] font-medium transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

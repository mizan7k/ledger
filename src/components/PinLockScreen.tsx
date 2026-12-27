import { useState, type FormEvent } from 'react';
import { Building2, Lock } from 'lucide-react';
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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left / Top Photo Panel */}
      <div className="relative h-56 sm:h-72 lg:h-auto lg:col-span-6 xl:col-span-7 overflow-hidden bg-slate-900">
        <img
          src={HERO_IMAGE_SRC}
          alt="Ali Amjad's Clock tower"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/50 via-transparent to-slate-950/35" />
        <div className="relative z-10 h-full flex flex-col justify-between p-6 lg:p-10 xl:p-12 text-white">
          <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight drop-shadow-sm">
            <Building2 className="w-5 h-5" />
            <span>{portfolioTitle}</span>
          </div>
        </div>
      </div>

      {/* Right PIN Unlock Column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center p-8 sm:p-12 lg:p-16 bg-white">
        <div className="w-full max-w-sm mx-auto space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center mb-3">
              <Lock className="w-4 h-4" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Enter PIN
            </h1>
            <p className="text-sm text-slate-500">
              {reason === 'inactivity'
                ? `Locked after ${autoLockMinutes} minutes of inactivity.`
                : 'Workspace locked.'}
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
                className="w-full px-4 py-3 text-center text-lg font-mono tracking-[0.35em] border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </label>

            {error && (
              <p className="text-xs text-red-700 text-center">{error}</p>
            )}

            <button
              type="submit"
              disabled={checking || pin.length < 4}
              className="w-full px-4 py-3 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {checking ? 'Checking...' : 'Unlock'}
            </button>
          </form>

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onSignOut}
              className="text-xs text-slate-400 hover:text-slate-700 transition-colors"
            >
              Forgot PIN? Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

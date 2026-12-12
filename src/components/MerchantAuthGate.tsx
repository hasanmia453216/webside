import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface MerchantAuthGateProps {
  isChecking: boolean;
  isSigningIn: boolean;
  error: string;
  onSignIn: () => void;
  onBackToStorefront: () => void;
}

export function MerchantAuthGate({
  isChecking,
  isSigningIn,
  error,
  onSignIn,
  onBackToStorefront,
}: MerchantAuthGateProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F6F2] px-6 py-12 text-[#18181B]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E3DC] bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-[var(--font-display)] text-2xl font-semibold tracking-tight text-[#18181B]">
            H.I.A Shopbd.com
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
            <Lock className="h-4 w-4" />
          </div>
        </div>

        <h1 className="mt-6 text-lg font-semibold text-[#18181B]">Merchant Console Sign-In</h1>
        <p className="mt-2 text-xs leading-relaxed text-[#52525B]">
          This area is restricted to the authorized store owner. Sign in with your verified Google
          administrator account to manage products, orders, and Google Sheets AI reports.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <div className="flex justify-center">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isChecking || isSigningIn}
              label={
                isChecking
                  ? 'Verifying session...'
                  : isSigningIn
                    ? 'Signing in...'
                    : 'Sign in with Google'
              }
            />
          </div>

          <button
            type="button"
            onClick={onBackToStorefront}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] text-xs font-medium text-[#52525B] transition-colors hover:bg-[#F2F1ED] hover:text-[#18181B]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Storefront</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { supabase, logAdminEvent } from '../lib/supabase';
import { AdminRole } from '../types';
import { MfaChallenge, MfaSetup, getVerifiedTotpFactor } from './admin/MfaComponents';

interface AdminLoginScreenProps {
  onLoginSuccess: (role: AdminRole) => void;
}

type Step = { kind: 'credentials' } | { kind: 'mfa-setup' } | { kind: 'mfa-challenge'; factorId: string };

const GENERIC_LOGIN_ERROR = 'Invalid administrator email or password.';

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onLoginSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'credentials' });

  const cancel = async () => {
    await supabase.auth.signOut();
    setPassword('');
    setStep({ kind: 'credentials' });
  };

  /** Asks the database whether this session may use the admin dashboard. */
  const finish = async () => {
    const { data: status, error } = await supabase.rpc('admin_status');
    if (error || !status?.is_admin_account) {
      await supabase.auth.signOut();
      setErrorMsg(GENERIC_LOGIN_ERROR);
      setStep({ kind: 'credentials' });
      return;
    }
    if (status.has_access) {
      void logAdminEvent('admin_sign_in', 'admin_user', undefined, { aal: status.aal });
      setPassword('');
      onLoginSuccess(status.role === 'owner' ? 'owner' : 'staff');
      return;
    }
    // Password was right; the second step is still needed.
    const factorId = await getVerifiedTotpFactor();
    setStep(factorId ? { kind: 'mfa-challenge', factorId } : { kind: 'mfa-setup' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email || !password) {
      setErrorMsg('Please enter email and password.');
      return;
    }
    setIsLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        // Same message for unknown emails and wrong passwords.
        setErrorMsg(/rate|too many/i.test(signInError.message)
          ? 'Too many sign-in attempts. Please wait a few minutes and try again.'
          : GENERIC_LOGIN_ERROR);
        return;
      }
      await finish();
    } catch {
      setErrorMsg('Sign-in failed. Check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (step.kind !== 'credentials') {
    return (
      <div className="min-h-[85vh] flex items-center justify-center p-4 bg-surface-container-lowest">
        <div className="w-full max-w-md bg-surface border border-outline-variant/30 rounded-2xl shadow-xl overflow-hidden p-6 md:p-8">
          {step.kind === 'mfa-setup' ? (
            <MfaSetup onDone={() => void finish()} onCancel={() => void cancel()} />
          ) : (
            <MfaChallenge
              factorId={step.factorId}
              onDone={() => void finish()}
              onCancel={() => void cancel()}
              onFailedAttempt={() => void logAdminEvent('admin_sign_in_mfa_failed', 'admin_user')}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4 bg-surface-container-lowest">
      <div className="w-full max-w-md bg-surface border border-outline-variant/30 rounded-2xl shadow-xl overflow-hidden p-6 md:p-8">
        <div className="text-center mb-6">
          <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto mb-3">
            <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
          </div>
          <h2 className="text-2xl font-bold text-on-surface">Admin Portal Login</h2>
          <p className="text-xs text-on-surface-variant mt-1">Sign in with authorized administrator credentials</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-medium flex items-center gap-2">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{errorMsg}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1.5">Administrator Email</label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">email</span>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface text-sm focus:outline-none focus:border-primary transition-all"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1.5">Password</label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">lock</span>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface text-sm focus:outline-none focus:border-primary transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-lg">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-primary hover:brightness-110 text-on-primary font-bold py-3 rounded-xl text-sm transition-all shadow-md hover:shadow-lg active:scale-[0.99] flex items-center justify-center gap-2 mt-6 disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <span className="material-symbols-outlined animate-spin text-lg">sync</span>
                <span>Verifying…</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-lg">admin_panel_settings</span>
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

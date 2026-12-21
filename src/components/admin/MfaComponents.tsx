import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { isReauthRequired } from '../../lib/friendlyError';

const codeInputClass =
  'w-full text-center tracking-[0.4em] text-xl font-bold py-3 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface focus:outline-none focus:border-primary';

function cleanCode(value: string) {
  return value.replace(/\D/g, '').slice(0, 6);
}

/** The admin's verified authenticator app, if they have one. */
export async function getVerifiedTotpFactor(): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp.find((factor) => factor.status === 'verified')?.id ?? null;
}

async function verifyCode(factorId: string, code: string) {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw new Error('That code did not work. Check the time on your phone and try the newest code.');
}

/** First sign-in: connect an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…). */
export const MfaSetup: React.FC<{ onDone: () => void; onCancel: () => void }> = ({ onDone, onCancel }) => {
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        // Remove half-finished setups so a fresh QR code can be shown.
        const { data } = await supabase.auth.mfa.listFactors();
        for (const old of data?.all ?? []) {
          if (old.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: old.id });
        }
        const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
          factorType: 'totp',
          friendlyName: `Patel admin ${new Date().toISOString().slice(0, 10)}`,
        });
        if (enrollError || !enrolled) throw enrollError ?? new Error('Setup failed');
        setFactor({ id: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
      } catch {
        setError('Two-step sign-in could not be started. Check that it is turned on in Supabase (Authentication › Multi-Factor), then try again.');
      }
    })();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!factor || code.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await verifyCode(factor.id, code);
      void supabase.rpc('log_admin_event', { p_action: 'mfa_enrolled', p_resource_type: 'admin_user' });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="text-sm text-on-surface-variant space-y-2">
        <p className="font-bold text-on-surface">Set up two-step sign-in</p>
        <p>Admin accounts need a code from an authenticator app as well as the password. This protects the store's orders, payments and customer details if a password is ever stolen.</p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>Install <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong> on your phone.</li>
          <li>In the app, tap <strong>+</strong> and scan this code.</li>
          <li>Type the 6-digit code the app shows.</li>
        </ol>
      </div>
      {factor ? (
        <div className="flex flex-col items-center gap-2">
          <img src={factor.qr} alt="QR code for your authenticator app" className="w-48 h-48 bg-white p-2 rounded-xl border" />
          <p className="text-[11px] text-on-surface-variant text-center">
            Can't scan? Enter this key in the app:<br />
            <code className="font-mono text-xs break-all select-all text-on-surface">{factor.secret}</code>
          </p>
        </div>
      ) : !error ? (
        <p className="text-sm text-on-surface-variant text-center py-8">Preparing…</p>
      ) : null}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        value={code}
        onChange={(e) => setCode(cleanCode(e.target.value))}
        className={codeInputClass}
        disabled={!factor}
        aria-label="6-digit code"
      />
      {error && <p className="text-xs font-bold text-error">{error}</p>}
      <button type="submit" disabled={busy || !factor || code.length !== 6} className="w-full bg-primary text-on-primary py-3 rounded-xl font-bold text-sm disabled:opacity-50">
        {busy ? 'Checking…' : 'Turn on and continue'}
      </button>
      <button type="button" onClick={onCancel} className="w-full text-xs font-bold text-on-surface-variant hover:underline">Cancel and sign out</button>
    </form>
  );
};

/** Ask for the current code from the admin's authenticator app. */
export const MfaChallenge: React.FC<{
  factorId: string;
  onDone: () => void;
  onCancel: () => void;
  title?: string;
  description?: string;
  cancelLabel?: string;
  onFailedAttempt?: () => void;
}> = ({ factorId, onDone, onCancel, title = 'Enter your sign-in code', description = 'Open your authenticator app and type the 6-digit code for Patel Online Store.', cancelLabel = 'Cancel and sign out', onFailedAttempt }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await verifyCode(factorId, code);
      onDone();
    } catch (err) {
      setCode('');
      onFailedAttempt?.();
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <p className="font-bold text-on-surface">{title}</p>
        <p className="text-sm text-on-surface-variant mt-1">{description}</p>
      </div>
      <input
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        value={code}
        onChange={(e) => setCode(cleanCode(e.target.value))}
        className={codeInputClass}
        aria-label="6-digit code"
      />
      {error && <p className="text-xs font-bold text-error">{error}</p>}
      <button type="submit" disabled={busy || code.length !== 6} className="w-full bg-primary text-on-primary py-3 rounded-xl font-bold text-sm disabled:opacity-50">
        {busy ? 'Checking…' : 'Confirm'}
      </button>
      <button type="button" onClick={onCancel} className="w-full text-xs font-bold text-on-surface-variant hover:underline">{cancelLabel}</button>
    </form>
  );
};

/**
 * Wraps sensitive actions. If the database answers "REAUTH_REQUIRED", asks for
 * a fresh authenticator code and then retries the action once.
 */
export function useReauth() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const pending = useRef<{ retry: () => Promise<unknown>; resolve: (value: unknown) => void; reject: (reason: unknown) => void } | null>(null);

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      if (!isReauthRequired(error)) throw error;
      const factor = await getVerifiedTotpFactor();
      if (!factor) throw error;
      return new Promise<T>((resolve, reject) => {
        pending.current = { retry: action, resolve: resolve as (value: unknown) => void, reject };
        setFactorId(factor);
      });
    }
  }, []);

  const close = () => {
    setFactorId(null);
    pending.current = null;
  };

  const dialog = factorId ? (
    <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 shadow-2xl">
        <MfaChallenge
          factorId={factorId}
          title="Confirm it's you"
          description="This change affects payments or admin access. Enter the current code from your authenticator app."
          cancelLabel="Cancel"
          onCancel={() => {
            pending.current?.reject(new Error('Cancelled. Nothing was changed.'));
            close();
          }}
          onDone={async () => {
            const current = pending.current;
            close();
            if (!current) return;
            try {
              current.resolve(await current.retry());
            } catch (err) {
              current.reject(err);
            }
          }}
        />
      </div>
    </div>
  ) : null;

  return { run, dialog };
}

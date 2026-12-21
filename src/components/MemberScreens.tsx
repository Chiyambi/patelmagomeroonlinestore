import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/friendlyError';
import { MALAWI_DISTRICTS } from '../lib/districts';
import { useStoreSettings } from '../lib/storeSettings';
import {
  MemberDashboard,
  fetchMemberDashboard,
  getRememberedReferralCode,
  lookupReferralCode,
  normalizeReferralCode,
  referralLink,
  useMember,
} from '../lib/members';
import { LoadingBlock, PageHeader } from './ContentBits';
import { WhatsAppIcon } from './WhatsAppIcon';

const inputClass = 'w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';
const labelClass = 'block text-sm font-bold text-on-surface mb-1';
const formCard = 'bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 sm:p-8 shadow-sm';

/** Turns Supabase auth errors into plain language. */
function authErrorMessage(error: unknown): string {
  const message = (error as { message?: string })?.message || '';
  if (/invalid login credentials/i.test(message)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(message)) return 'Please confirm your email first. Check your inbox for the link we sent.';
  if (/password should be at least/i.test(message)) return 'Use at least 10 characters, including letters and numbers.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Please wait a few minutes and try again.';
  if (/already (registered|exists)/i.test(message)) return 'An account with this email already exists. Please sign in instead.';
  return message || friendlyError(error);
}

const formatMoney = (value: number, currency: string) => `${currency} ${Number(value || 0).toLocaleString()}`;

// ──────────────────────────────────────────────
// Register
// ──────────────────────────────────────────────

export const RegisterScreen: React.FC = () => {
  const { register, member } = useMember();
  const [searchParams] = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState(() => normalizeReferralCode(searchParams.get('ref')) || getRememberedReferralCode());
  const [referrerName, setReferrerName] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'check-email'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setReferrerName(null);
    const code = normalizeReferralCode(referralCode);
    if (code.length < 6) return;
    const timer = window.setTimeout(async () => {
      const name = await lookupReferralCode(code);
      if (active) setReferrerName(name);
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [referralCode]);

  if (member) return <Navigate to="/account" replace />;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Use at least 10 characters, including letters and numbers.');
      return;
    }
    const code = normalizeReferralCode(referralCode);
    if (code && !(await lookupReferralCode(code))) {
      setError('That referral code was not found. Check it with the person who invited you, or leave it empty.');
      return;
    }
    setStatus('saving');
    try {
      const { needsEmailConfirmation } = await register({ fullName, email, password, phone, district, referralCode: code });
      setStatus(needsEmailConfirmation ? 'check-email' : 'idle');
    } catch (err) {
      setStatus('idle');
      setError(authErrorMessage(err));
    }
  };

  if (status === 'check-email') {
    return (
      <main className="max-w-lg mx-auto px-margin-mobile py-12">
        <div className={`${formCard} text-center`}>
          <span className="material-symbols-outlined text-5xl text-primary">mark_email_read</span>
          <h1 className="text-2xl font-bold text-on-background mt-2">Check your email</h1>
          <p className="text-on-surface-variant mt-2">
            We sent a confirmation link to <strong>{email}</strong>. Open it to finish creating your account, then sign in.
          </p>
          <Link to="/login" className="inline-block mt-6 bg-primary text-on-primary px-6 py-3 rounded-xl font-bold">Go to sign in</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-lg mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Join us"
        title="Create your account"
        description="Register to get your own referral link. When friends you invite buy from us, we record that they came through you."
        crumbs={[{ label: 'Register' }]}
      />
      <form onSubmit={handleSubmit} className={`${formCard} space-y-4`}>
        <label className="block">
          <span className={labelClass}>Full name</span>
          <input required maxLength={120} autoComplete="name" className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </label>
        <label className="block">
          <span className={labelClass}>Email</span>
          <input required type="email" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className={labelClass}>Phone number</span>
            <input
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              placeholder="e.g. 0991234567"
              className={inputClass}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))}
            />
          </label>
          <label className="block">
            <span className={labelClass}>District</span>
            <select required className={inputClass} value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">Select district</option>
              {MALAWI_DISTRICTS.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className={labelClass}>Password</span>
          <input required type="password" minLength={10} autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="text-xs text-on-surface-variant">At least 10 characters, with letters and numbers.</span>
        </label>
        <label className="block">
          <span className={labelClass}>Referral code (optional)</span>
          <input
            className={`${inputClass} uppercase tracking-widest`}
            value={referralCode}
            maxLength={12}
            onChange={(e) => setReferralCode(normalizeReferralCode(e.target.value))}
            placeholder="Code from the person who invited you"
          />
          {referrerName && <span className="text-xs font-bold text-primary">Invited by {referrerName}</span>}
        </label>
        {error && <p className="text-sm font-bold text-error" role="alert">{error}</p>}
        <button type="submit" disabled={status === 'saving'} className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-bold hover:brightness-110 disabled:opacity-60">
          {status === 'saving' ? 'Creating account…' : 'Create account'}
        </button>
        <p className="text-sm text-center text-on-surface-variant">
          Already registered? <Link to="/login" className="font-bold text-primary hover:underline">Sign in</Link>
        </p>
      </form>
    </main>
  );
};

// ──────────────────────────────────────────────
// Sign in + forgot password
// ──────────────────────────────────────────────

export const MemberLoginScreen: React.FC = () => {
  const { signIn, sendPasswordReset, member, session, isLoading } = useMember();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset' | 'reset-sent'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isLoading && member) return <Navigate to="/account" replace />;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordReset(email);
        setMode('reset-sent');
      } else {
        await signIn(email, password);
        navigate('/account');
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="max-w-md mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader title={mode === 'login' ? 'Sign in' : 'Reset your password'} crumbs={[{ label: 'Sign in' }]} />
      {session && !member && !isLoading && (
        <p className="mb-4 rounded-xl bg-surface-container p-3 text-sm text-on-surface-variant">
          You're signed in with an account that isn't a member account (for example an admin account).
        </p>
      )}
      {mode === 'reset-sent' ? (
        <div className={`${formCard} text-center`}>
          <span className="material-symbols-outlined text-5xl text-primary">mail</span>
          <p className="mt-2 text-on-surface">If an account exists for <strong>{email}</strong>, we've sent a link to reset the password.</p>
          <button type="button" onClick={() => setMode('login')} className="mt-4 font-bold text-primary hover:underline">Back to sign in</button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className={`${formCard} space-y-4`}>
          <label className="block">
            <span className={labelClass}>Email</span>
            <input required type="email" autoComplete="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode === 'login' && (
            <label className="block">
              <span className={labelClass}>Password</span>
              <input required type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          {error && <p className="text-sm font-bold text-error" role="alert">{error}</p>}
          <button type="submit" disabled={busy} className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-bold hover:brightness-110 disabled:opacity-60">
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Send reset link'}
          </button>
          <div className="flex justify-between gap-3 text-sm">
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'reset' : 'login'); setError(''); }} className="font-bold text-primary hover:underline">
              {mode === 'login' ? 'Forgot password?' : 'Back to sign in'}
            </button>
            <Link to="/register" className="font-bold text-primary hover:underline">Create account</Link>
          </div>
        </form>
      )}
    </main>
  );
};

export const ResetPasswordScreen: React.FC = () => {
  const navigate = useNavigate();
  const { session, isLoading } = useMember();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Use at least 10 characters, including letters and numbers.');
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) setError(authErrorMessage(updateError));
    else navigate('/account');
  };

  if (isLoading) return <LoadingBlock />;

  return (
    <main className="max-w-md mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader title="Choose a new password" crumbs={[{ label: 'Reset password' }]} />
      {!session ? (
        <div className={formCard}>
          <p className="text-on-surface">This reset link has expired or was already used.</p>
          <Link to="/login" className="inline-block mt-4 font-bold text-primary hover:underline">Request a new link</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className={`${formCard} space-y-4`}>
          <label className="block">
            <span className={labelClass}>New password</span>
            <input required type="password" minLength={10} autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="text-sm font-bold text-error" role="alert">{error}</p>}
          <button type="submit" disabled={busy} className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-bold disabled:opacity-60">
            {busy ? 'Saving…' : 'Save password'}
          </button>
        </form>
      )}
    </main>
  );
};

// ──────────────────────────────────────────────
// Account dashboard
// ──────────────────────────────────────────────

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone = /paid|shipped/i.test(status)
    ? 'bg-primary-fixed text-on-primary-fixed'
    : /reject|cancel/i.test(status)
      ? 'bg-error-container text-on-error-container'
      : 'bg-secondary-container text-on-secondary-container';
  return <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${tone}`}>{status}</span>;
};

export const AccountScreen: React.FC = () => {
  const { member, session, isLoading, signOut, updateProfile } = useMember();
  const { settings } = useStoreSettings();
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<MemberDashboard | null>(null);
  const [dashboardError, setDashboardError] = useState('');
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState({ fullName: '', phone: '', district: '' });
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    if (!member) return;
    setProfile({ fullName: member.fullName, phone: member.phone || '', district: member.district || '' });
    fetchMemberDashboard()
      .then(setDashboard)
      .catch((err) => setDashboardError(friendlyError(err)));
  }, [member]);

  if (isLoading) return <LoadingBlock />;
  if (!session) return <Navigate to="/login" replace />;
  if (!member) {
    return (
      <main className="max-w-lg mx-auto px-margin-mobile py-12">
        <div className={`${formCard} text-center space-y-3`}>
          <h1 className="text-xl font-bold">No member profile for this account</h1>
          <p className="text-on-surface-variant">This login is not a member account. Sign out and register to get a referral link.</p>
          <button type="button" onClick={() => void signOut()} className="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold">Sign out</button>
        </div>
      </main>
    );
  }

  const link = referralLink(member.referralCode);
  const shareText = `I buy natural wellness products from ${settings.businessName}. Shop here with my link: ${link}`;
  const paidReferredOrders = dashboard?.referred_orders.filter((order) => /paid|shipped/i.test(order.status)) || [];
  const paidTotal = paidReferredOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy your referral link:', link);
    }
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileError('');
    try {
      await updateProfile(profile);
      setEditing(false);
    } catch (err) {
      setProfileError(friendlyError(err));
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader eyebrow="My account" title={`Hello, ${member.fullName.split(' ')[0]}`} crumbs={[{ label: 'My account' }]} />

      {/* Referral link */}
      <section className="bg-primary text-on-primary rounded-2xl p-6 sm:p-8 mb-6">
        <h2 className="text-xl font-bold">Your referral link</h2>
        <p className="opacity-90 mt-1">Share it with friends. When they buy or register through it, we record that they came from you.</p>
        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <input readOnly value={link} onFocus={(e) => e.target.select()} className="flex-1 min-w-0 rounded-xl bg-white/15 border border-white/30 px-4 py-3 font-mono text-sm" aria-label="Referral link" />
          <button type="button" onClick={copyLink} className="bg-white text-primary px-5 py-3 rounded-xl font-bold">
            {copied ? 'Copied!' : 'Copy link'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-green-600 text-white px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2"
          >
            <WhatsAppIcon className="w-5 h-5 fill-current" />
            Share
          </a>
        </div>
        <p className="mt-3 text-sm opacity-90">Your code: <strong className="tracking-widest text-base">{member.referralCode}</strong> (friends can also type it at checkout)</p>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {[
          { label: 'People who joined with your link', value: dashboard ? String(dashboard.referred_members.length) : '…' },
          { label: 'Orders from your referrals', value: dashboard ? String(dashboard.referred_orders.length) : '…' },
          { label: 'Confirmed sales from referrals', value: dashboard ? formatMoney(paidTotal, settings.currencyCode) : '…' },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5">
            <p className="text-sm text-on-surface-variant">{stat.label}</p>
            <p className="text-2xl font-black text-on-background mt-1">{stat.value}</p>
          </div>
        ))}
      </section>
      {dashboardError && <p className="mb-6 text-sm font-bold text-error">{dashboardError}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <section className={formCard}>
          <h2 className="text-lg font-bold text-on-background mb-3">Orders from your referrals</h2>
          {!dashboard ? <LoadingBlock /> : dashboard.referred_orders.length === 0 ? (
            <p className="text-on-surface-variant text-sm">No orders yet. Share your link to get started.</p>
          ) : (
            <ul className="divide-y divide-outline-variant/30">
              {dashboard.referred_orders.map((order) => (
                <li key={order.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-on-surface truncate">{order.customer} · {order.product}</p>
                    <p className="text-xs text-on-surface-variant">{order.date} · {formatMoney(order.total, settings.currencyCode)}</p>
                  </div>
                  <StatusPill status={order.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={formCard}>
          <h2 className="text-lg font-bold text-on-background mb-3">People who joined with your link</h2>
          {!dashboard ? <LoadingBlock /> : dashboard.referred_members.length === 0 ? (
            <p className="text-on-surface-variant text-sm">Nobody yet.</p>
          ) : (
            <ul className="divide-y divide-outline-variant/30">
              {dashboard.referred_members.map((person, index) => (
                <li key={`${person.name}-${index}`} className="py-3 flex justify-between gap-3">
                  <span className="font-bold text-on-surface">{person.name}{person.district ? <span className="font-normal text-on-surface-variant"> · {person.district}</span> : null}</span>
                  <span className="text-xs text-on-surface-variant">{new Date(person.joined).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className={formCard}>
          <h2 className="text-lg font-bold text-on-background mb-3">My orders</h2>
          {!dashboard ? <LoadingBlock /> : dashboard.my_orders.length === 0 ? (
            <p className="text-on-surface-variant text-sm">You haven't ordered while signed in yet. <Link to="/products" className="font-bold text-primary hover:underline">Shop now</Link></p>
          ) : (
            <ul className="divide-y divide-outline-variant/30">
              {dashboard.my_orders.map((order) => (
                <li key={order.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-on-surface truncate">{order.product}</p>
                    <p className="text-xs text-on-surface-variant">{order.id} · {order.date} · {formatMoney(order.total, settings.currencyCode)}</p>
                  </div>
                  <StatusPill status={order.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={formCard}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-on-background">My details</h2>
            {!editing && <button type="button" onClick={() => setEditing(true)} className="text-sm font-bold text-primary hover:underline">Edit</button>}
          </div>
          {editing ? (
            <form onSubmit={saveProfile} className="space-y-3">
              <label className="block"><span className={labelClass}>Full name</span><input required maxLength={120} className={inputClass} value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} /></label>
              <label className="block"><span className={labelClass}>Phone</span><input type="tel" maxLength={20} className={inputClass} value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value.replace(/[^\d+ ]/g, '') })} /></label>
              <label className="block">
                <span className={labelClass}>District</span>
                <select className={inputClass} value={profile.district} onChange={(e) => setProfile({ ...profile, district: e.target.value })}>
                  <option value="">Select district</option>
                  {MALAWI_DISTRICTS.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              {profileError && <p className="text-sm font-bold text-error">{profileError}</p>}
              <div className="flex gap-2">
                <button type="submit" className="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-bold">Save</button>
                <button type="button" onClick={() => setEditing(false)} className="border border-outline-variant px-5 py-2.5 rounded-xl font-bold">Cancel</button>
              </div>
            </form>
          ) : (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-on-surface-variant">Name</dt><dd className="font-bold text-right">{member.fullName}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-on-surface-variant">Email</dt><dd className="font-bold text-right break-all">{session.user.email}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-on-surface-variant">Phone</dt><dd className="font-bold text-right">{member.phone || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-on-surface-variant">District</dt><dd className="font-bold text-right">{member.district || '—'}</dd></div>
            </dl>
          )}
          <button
            type="button"
            onClick={async () => { await signOut(); navigate('/'); }}
            className="mt-6 w-full border border-outline-variant py-2.5 rounded-xl font-bold text-error hover:bg-red-50"
          >
            Sign out
          </button>
        </section>
      </div>
    </main>
  );
};

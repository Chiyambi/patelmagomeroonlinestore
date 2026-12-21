import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Member } from '../types';
import { supabase } from './supabase';

/*
 * Registered members (customers / business partners).
 * A member gets a referral code; anyone who orders with that code, or registers
 * with it, is credited to them. Credit is worked out by the database, not here.
 */

const REFERRAL_STORAGE_KEY = 'patel_referral';
const REFERRAL_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REFERRAL_CODE_PATTERN = /^[A-Z0-9]{6,12}$/;

export function normalizeReferralCode(value: string | null | undefined): string {
  return (value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

/** Remembers a code from a shared link (?ref=CODE) for 30 days on this device. */
export function rememberReferralCode(code: string): void {
  const normalized = normalizeReferralCode(code);
  if (!REFERRAL_CODE_PATTERN.test(normalized)) return;
  try {
    window.localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify({ code: normalized, savedAt: Date.now() }));
  } catch {
    /* storage unavailable (private mode) — the code can still be typed in */
  }
}

export function getRememberedReferralCode(): string {
  try {
    const raw = window.localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { code?: string; savedAt?: number };
    if (!parsed.code || !parsed.savedAt || Date.now() - parsed.savedAt > REFERRAL_TTL_MS) return '';
    return normalizeReferralCode(parsed.code);
  } catch {
    return '';
  }
}

/** Returns the first name of the member who owns the code, or null if the code is unknown. */
export async function lookupReferralCode(code: string): Promise<string | null> {
  const normalized = normalizeReferralCode(code);
  if (!REFERRAL_CODE_PATTERN.test(normalized)) return null;
  const { data, error } = await supabase.rpc('lookup_referral_code', { p_code: normalized });
  if (error) return null;
  return (data as string | null) || null;
}

export function referralLink(code: string): string {
  return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
}

export interface MemberDashboard {
  referred_members: Array<{ name: string; district?: string | null; joined: string }>;
  referred_orders: Array<{ id: string; customer: string; product: string; total: number; status: string; date: string }>;
  my_orders: Array<{ id: string; product: string; total: number; status: string; date: string }>;
}

export async function fetchMemberDashboard(): Promise<MemberDashboard> {
  const { data, error } = await supabase.rpc('my_member_dashboard');
  if (error) throw error;
  return (data as MemberDashboard) || { referred_members: [], referred_orders: [], my_orders: [] };
}

const fromMemberRow = (row: Record<string, any>): Member => ({
  userId: row.user_id,
  fullName: row.full_name,
  phone: row.phone,
  district: row.district,
  referralCode: row.referral_code,
  referredBy: row.referred_by,
  createdAt: row.created_at,
});

export async function fetchAllMembers(): Promise<Member[]> {
  const { data, error } = await supabase.from('members').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(fromMemberRow);
}

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  district: string;
  referralCode?: string;
}

interface MemberContextValue {
  session: Session | null;
  member: Member | null;
  isLoading: boolean;
  register: (input: RegisterInput) => Promise<{ needsEmailConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateProfile: (patch: { fullName: string; phone: string; district: string }) => Promise<void>;
  refresh: () => Promise<void>;
}

const MemberContext = createContext<MemberContextValue | null>(null);

export const MemberProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadMember = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setMember(null);
      return;
    }
    const { data } = await supabase.from('members').select('*').eq('user_id', userId).maybeSingle();
    setMember(data ? fromMemberRow(data) : null);
  }, []);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadMember(data.session?.user.id);
      if (active) setIsLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      // Defer the query so it does not run inside the auth callback.
      setTimeout(() => { void loadMember(nextSession?.user.id); }, 0);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadMember]);

  const value = useMemo<MemberContextValue>(() => ({
    session,
    member,
    isLoading,
    register: async ({ fullName, email, password, phone, district, referralCode }) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/account`,
          data: {
            account_type: 'member',
            full_name: fullName.trim(),
            phone: phone.trim(),
            district: district.trim(),
            referral_code: normalizeReferralCode(referralCode),
          },
        },
      });
      if (error) throw error;
      // Supabase returns a user with no identities when the email is already registered.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('An account with this email already exists. Please sign in instead.');
      }
      return { needsEmailConfirmation: !data.session };
    },
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    },
    signOut: async () => {
      await supabase.auth.signOut();
      setMember(null);
    },
    sendPasswordReset: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
    },
    updateProfile: async ({ fullName, phone, district }) => {
      if (!session) throw new Error('Please sign in again.');
      const { error } = await supabase
        .from('members')
        .update({ full_name: fullName.trim(), phone: phone.trim() || null, district: district.trim() || null })
        .eq('user_id', session.user.id);
      if (error) throw error;
      await loadMember(session.user.id);
    },
    refresh: () => loadMember(session?.user.id),
  }), [session, member, isLoading, loadMember]);

  return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
};

export function useMember(): MemberContextValue {
  const value = useContext(MemberContext);
  if (!value) throw new Error('useMember must be used inside MemberProvider');
  return value;
}

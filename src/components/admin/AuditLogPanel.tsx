import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';

interface AuditEntry {
  id: number;
  created_at: string;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  result: string;
  severity: 'info' | 'warning' | 'critical';
  details: Record<string, unknown>;
}

const LABELS: Record<string, string> = {
  payment_accounts_changed: 'Payment account details changed',
  payment_verified: 'Payment approved',
  payment_rejected: 'Payment rejected',
  staff_account_created: 'Admin account created',
  staff_account_removed: 'Admin account removed',
  staff_role_changed: 'Admin role changed',
  price_changed: 'Price changed',
  stock_changed: 'Stock changed',
  order_deleted: 'Order deleted',
  order_cancelled: 'Order cancelled',
  in_store_sale: 'In-store sale',
  export_csv: 'Data exported',
  settings_changed: 'Settings changed',
  admin_sign_in: 'Admin signed in',
  admin_sign_in_mfa_failed: 'Wrong sign-in code entered',
  view_payment_proof: 'Payment proof opened',
};

const SEVERITY_STYLE: Record<AuditEntry['severity'], string> = {
  critical: 'bg-red-50 text-red-700 border-red-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  info: 'bg-surface-container text-on-surface-variant border-outline-variant/40',
};

/** Owner-only view of the append-only audit log, with critical events highlighted. */
export const AuditLogPanel: React.FC = () => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'important'>('important');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(200);
    if (filter === 'important') query = query.in('severity', ['warning', 'critical']);
    const { data, error: loadError } = await query;
    if (loadError) setError(friendlyError(loadError));
    else { setEntries((data || []) as AuditEntry[]); setError(''); }
    setLoading(false);
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  const recentCritical = entries.filter((e) => e.severity === 'critical' && Date.now() - new Date(e.created_at).getTime() < 7 * 86400000);

  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-on-surface flex items-center gap-2"><span className="material-symbols-outlined text-primary">shield</span>Security log</h3>
          <p className="text-xs text-on-surface-variant mt-1">Every payment approval, price, stock, staff and payment-account change. Entries cannot be edited or deleted.</p>
        </div>
        <div className="flex gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value as 'all' | 'important')} className="bg-surface-container-low border border-outline-variant rounded-lg px-2 py-1.5 text-xs font-bold">
            <option value="important">Important only</option>
            <option value="all">Everything</option>
          </select>
          <button type="button" onClick={() => void load()} className="bg-surface-container border border-outline-variant rounded-lg px-3 py-1.5 text-xs font-bold">Refresh</button>
        </div>
      </div>

      {recentCritical.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm p-3">
          <strong>{recentCritical.length} critical change{recentCritical.length === 1 ? '' : 's'} in the last 7 days.</strong> Check that each one was made by you or someone you trust.
        </div>
      )}

      {loading ? <p className="text-sm text-on-surface-variant">Loading…</p> : error ? <p className="text-sm font-bold text-error">{error}</p> : entries.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Nothing recorded yet.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/30 max-h-[480px] overflow-y-auto text-sm">
          {entries.map((entry) => (
            <li key={entry.id} className="py-2.5 flex flex-wrap items-start gap-3">
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${SEVERITY_STYLE[entry.severity]}`}>{entry.severity}</span>
              <div className="flex-1 min-w-[200px]">
                <p className="font-bold text-on-surface">{LABELS[entry.action] || entry.action.replace(/_/g, ' ')}{entry.resource_id ? <span className="font-mono font-normal text-xs text-on-surface-variant"> · {entry.resource_id}</span> : null}</p>
                <p className="text-xs text-on-surface-variant">{entry.actor_email || entry.actor_role || 'system'} · {new Date(entry.created_at).toLocaleString()}</p>
                {entry.details && Object.keys(entry.details).length > 0 && (
                  <details className="mt-1">
                    <summary className="text-[11px] text-primary cursor-pointer">Details</summary>
                    <pre className="text-[11px] bg-surface-container-low rounded-lg p-2 mt-1 whitespace-pre-wrap break-all">{JSON.stringify(entry.details, null, 2)}</pre>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

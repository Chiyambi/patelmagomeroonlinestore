import React, { useEffect, useMemo, useState } from 'react';
import { Member, Order } from '../../types';
import { fetchAllMembers } from '../../lib/members';
import { friendlyError } from '../../lib/friendlyError';

const isConfirmed = (status: string) => status === 'Paid' || status === 'Shipped';

function downloadCsv(rows: Array<Record<string, string | number>>, filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (value: string | number) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((row) => headers.map((h) => escape(row[h])).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Registered members, who referred whom, and the orders credited to each member. */
export const MembersPanel: React.FC<{ orders: Order[]; currencyCode: string }> = ({ orders, currencyCode }) => {
  const [members, setMembers] = useState<Member[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    fetchAllMembers()
      .then(setMembers)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setIsLoading(false));
  }, []);

  const rows = useMemo(() => {
    const byId = new Map(members.map((member) => [member.userId, member]));
    return members.map((member) => {
      const referredMembers = members.filter((other) => other.referredBy === member.userId);
      const referredOrders = orders.filter((order) => order.referrer_id === member.userId);
      const confirmed = referredOrders.filter((order) => isConfirmed(order.status));
      return {
        member,
        referrer: member.referredBy ? byId.get(member.referredBy) : undefined,
        referredMembers,
        referredOrders,
        confirmedCount: confirmed.length,
        confirmedTotal: confirmed.reduce((sum, order) => sum + Number(order.total || 0), 0),
      };
    }).sort((a, b) => b.confirmedTotal - a.confirmedTotal || b.referredOrders.length - a.referredOrders.length);
  }, [members, orders]);

  const filtered = rows.filter(({ member }) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [member.fullName, member.phone, member.district, member.referralCode].some((value) => (value || '').toLowerCase().includes(q));
  });

  const selected = rows.find((row) => row.member.userId === selectedId);
  const money = (value: number) => `${currencyCode} ${value.toLocaleString()}`;
  const totalReferredSales = rows.reduce((sum, row) => sum + row.confirmedTotal, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: 'Registered members', value: String(members.length) },
          { label: 'Joined through a referral', value: String(members.filter((member) => member.referredBy).length) },
          { label: 'Confirmed referral sales', value: money(totalReferredSales) },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">{stat.label}</p>
            <p className="text-2xl font-black text-on-surface mt-1">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone, district or code"
            className="w-full sm:w-80 bg-surface-container-low border border-outline-variant rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="button"
            onClick={() => downloadCsv(rows.map((row) => ({
              Name: row.member.fullName,
              Phone: row.member.phone || '',
              District: row.member.district || '',
              'Referral code': row.member.referralCode,
              'Referred by': row.referrer?.fullName || '',
              Joined: row.member.createdAt ? new Date(row.member.createdAt).toLocaleDateString() : '',
              'People referred': row.referredMembers.length,
              'Referral orders': row.referredOrders.length,
              'Confirmed referral orders': row.confirmedCount,
              'Confirmed referral sales': row.confirmedTotal,
            })), 'members-referrals.csv')}
            className="bg-secondary-container text-on-secondary-container px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">download</span>
            Export CSV
          </button>
        </div>

        {isLoading ? <p className="text-sm text-on-surface-variant">Loading…</p> : error ? (
          <p className="text-sm font-bold text-error">{error}</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{members.length === 0 ? 'No one has registered yet.' : 'No members match your search.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/40 text-on-surface-variant text-xs uppercase tracking-wider">
                  <th className="py-3 px-3">Member</th>
                  <th className="py-3 px-3">Code</th>
                  <th className="py-3 px-3">Referred by</th>
                  <th className="py-3 px-3 text-right">People referred</th>
                  <th className="py-3 px-3 text-right">Referral orders</th>
                  <th className="py-3 px-3 text-right">Confirmed sales</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr
                    key={row.member.userId}
                    onClick={() => setSelectedId(row.member.userId === selectedId ? null : row.member.userId)}
                    className={`border-b border-outline-variant/20 cursor-pointer ${row.member.userId === selectedId ? 'bg-primary-fixed/40' : 'hover:bg-surface-container-low'}`}
                  >
                    <td className="py-3 px-3">
                      <span className="font-bold text-on-surface block">{row.member.fullName}</span>
                      <span className="text-xs text-on-surface-variant">{[row.member.phone, row.member.district].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold">{row.member.referralCode}</td>
                    <td className="py-3 px-3 text-on-surface-variant">{row.referrer?.fullName || '—'}</td>
                    <td className="py-3 px-3 text-right">{row.referredMembers.length}</td>
                    <td className="py-3 px-3 text-right">{row.referredOrders.length}</td>
                    <td className="py-3 px-3 text-right font-bold text-primary">{money(row.confirmedTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-5 shadow-sm grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h4 className="font-bold text-on-surface mb-2">Orders referred by {selected.member.fullName}</h4>
            {selected.referredOrders.length === 0 ? <p className="text-sm text-on-surface-variant">None yet.</p> : (
              <ul className="divide-y divide-outline-variant/30 text-sm">
                {selected.referredOrders.map((order) => (
                  <li key={order.id} className="py-2 flex justify-between gap-3">
                    <span>
                      <span className="font-bold">{order.customerName}</span> · {order.product}
                      <span className="block text-xs text-on-surface-variant">{order.id} · {order.date} · {order.phoneNumber || ''}</span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block font-bold">{order.formattedTotal || money(Number(order.total || 0))}</span>
                      <span className="text-xs text-on-surface-variant">{order.status}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="font-bold text-on-surface mb-2">People who joined with their link</h4>
            {selected.referredMembers.length === 0 ? <p className="text-sm text-on-surface-variant">None yet.</p> : (
              <ul className="divide-y divide-outline-variant/30 text-sm">
                {selected.referredMembers.map((person) => (
                  <li key={person.userId} className="py-2 flex justify-between gap-3">
                    <span><span className="font-bold">{person.fullName}</span>{person.phone ? ` · ${person.phone}` : ''}</span>
                    <span className="text-xs text-on-surface-variant">{person.createdAt ? new Date(person.createdAt).toLocaleDateString() : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

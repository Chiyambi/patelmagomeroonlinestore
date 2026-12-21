import React, { useEffect, useState } from 'react';
import { PaymentMethodSetting, StoreSettings } from '../../types';
import { useStoreSettings } from '../../lib/storeSettings';
import { friendlyError } from '../../lib/friendlyError';
import { useReauth } from './MfaComponents';

const inputClass = 'w-full bg-surface-container-low border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';
const labelClass = 'block text-xs font-bold text-on-surface mb-1';

const linesToList = (value: string) => value.split(/\r?\n|,/).map((line) => line.trim()).filter(Boolean);

/** Owner-only editor for business details, homepage text and payment accounts. */
export const StoreSettingsEditor: React.FC<{ onNotify?: (message: string) => void }> = ({ onNotify }) => {
  const { settings, saveSettings } = useStoreSettings();
  const [draft, setDraft] = useState<StoreSettings>(settings);
  const [addressText, setAddressText] = useState(settings.addressLines.join('\n'));
  const [zonesText, setZonesText] = useState(settings.deliveryZones.join(', '));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setAddressText(settings.addressLines.join('\n'));
    setZonesText(settings.deliveryZones.join(', '));
  }, [settings]);

  const set = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const setPayment = (id: string, patch: Partial<PaymentMethodSetting>) =>
    setDraft((current) => ({
      ...current,
      paymentMethods: current.paymentMethods.map((method) => (method.id === id ? { ...method, ...patch } : method)),
    }));

  const missingPayment = draft.paymentMethods.some((method) => method.enabled && (!method.accountNumber?.trim() || !method.accountName?.trim()));

  const { run: withReauth, dialog: reauthDialog } = useReauth();

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const mapsUrl = (draft.mapsUrl || '').trim();
    if (mapsUrl && !/^https:\/\//i.test(mapsUrl)) {
      onNotify?.('⚠️ The map link must start with https://');
      return;
    }
    setSaving(true);
    try {
      // Changing payment accounts needs a fresh authenticator code.
      await withReauth(() => saveSettings({
        ...draft,
        addressLines: linesToList(addressText),
        deliveryZones: linesToList(zonesText),
        whatsapp: draft.whatsapp.replace(/\D/g, ''),
      }));
      onNotify?.('✅ Store settings saved.');
    } catch (error) {
      onNotify?.(`⚠️ ${friendlyError(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, key: 'businessName' | 'heroBadge' | 'heroTitle' | 'phone' | 'whatsapp' | 'email' | 'deliveryPromise' | 'warrantyText' | 'mapsUrl', props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input className={inputClass} value={draft[key] || ''} onChange={(e) => set(key, e.target.value)} {...props} />
    </label>
  );

  return (
    <>
    {reauthDialog}
    <form onSubmit={handleSave} className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm space-y-6">
      <div>
        <h3 className="text-headline-sm font-bold text-on-surface mb-1">Business details</h3>
        <p className="text-xs text-on-surface-variant">Shown in the header, footer, Business page, checkout and receipts.</p>
      </div>

      {missingPayment && (
        <p className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          <span className="material-symbols-outlined shrink-0">warning</span>
          Some payment methods have no account number or name. Customers will see "Not configured" at checkout until you fill them in or turn them off.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field('Business name', 'businessName', { required: true })}
        {field('Phone', 'phone', { type: 'tel', placeholder: '+265 …' })}
        {field('WhatsApp number', 'whatsapp', { inputMode: 'numeric', placeholder: '265881234567' })}
        {field('Email', 'email', { type: 'email' })}
      </div>
      <label className="block">
        <span className={labelClass}>Address (one line per row)</span>
        <textarea rows={3} className={inputClass} value={addressText} onChange={(e) => setAddressText(e.target.value)} />
      </label>
      {field('Google Maps link (optional)', 'mapsUrl', { type: 'url', placeholder: 'https://maps.google.com/…' })}
      <label className="block">
        <span className={labelClass}>About the business (Business page)</span>
        <textarea rows={5} className={inputClass} value={draft.aboutText || ''} onChange={(e) => set('aboutText', e.target.value)} />
      </label>

      <div className="border-t border-outline-variant/30 pt-5 space-y-4">
        <h4 className="font-bold text-on-surface">Home page</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('Badge above the headline', 'heroBadge')}
          {field('Headline', 'heroTitle', { required: true })}
        </div>
        <label className="block">
          <span className={labelClass}>Introduction</span>
          <textarea rows={3} className={inputClass} value={draft.heroDescription} onChange={(e) => set('heroDescription', e.target.value)} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('Trust line', 'warrantyText')}
          {field('Delivery line', 'deliveryPromise')}
        </div>
        <label className="block">
          <span className={labelClass}>Delivery areas (comma separated)</span>
          <input className={inputClass} value={zonesText} onChange={(e) => setZonesText(e.target.value)} />
        </label>
      </div>

      <div className="border-t border-outline-variant/30 pt-5 space-y-4">
        <div>
          <h4 className="font-bold text-on-surface">Payment accounts</h4>
          <p className="text-xs text-on-surface-variant">Customers send money to these accounts at checkout. Double-check every number.</p>
        </div>
        {draft.paymentMethods.map((method) => (
          <fieldset key={method.id} className="rounded-xl border border-outline-variant/50 p-4 space-y-3">
            <legend className="px-1 text-sm font-bold text-on-surface">{method.label}</legend>
            <label className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" className="h-5 w-5 accent-primary" checked={method.enabled} onChange={(e) => setPayment(method.id, { enabled: e.target.checked })} />
              Accept {method.label}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label>
                <span className={labelClass}>Label</span>
                <input className={inputClass} value={method.accountLabel || ''} onChange={(e) => setPayment(method.id, { accountLabel: e.target.value })} placeholder={method.id === 'bank' ? 'Account Number' : 'Code'} />
              </label>
              <label>
                <span className={labelClass}>{method.id === 'bank' ? 'Account number' : 'Number / merchant code'}</span>
                <input className={inputClass} value={method.accountNumber || ''} onChange={(e) => setPayment(method.id, { accountNumber: e.target.value })} required={method.enabled} />
              </label>
              <label>
                <span className={labelClass}>Account name</span>
                <input className={inputClass} value={method.accountName || ''} onChange={(e) => setPayment(method.id, { accountName: e.target.value })} required={method.enabled} />
              </label>
            </div>
            {method.id === 'bank' && (
              <label className="block">
                <span className={labelClass}>Bank name and branch</span>
                <input className={inputClass} value={method.instructions || ''} onChange={(e) => setPayment(method.id, { instructions: e.target.value })} placeholder="e.g. National Bank, Blantyre branch" />
              </label>
            )}
          </fieldset>
        ))}
      </div>

      <button type="submit" disabled={saving} className="bg-primary text-on-primary px-6 py-3 rounded-xl font-bold hover:brightness-110 disabled:opacity-50">
        {saving ? 'Saving…' : 'Save settings'}
      </button>
    </form>
    </>
  );
};

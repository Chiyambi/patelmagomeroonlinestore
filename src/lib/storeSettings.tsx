import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { StoreSettings } from '../types';
import { supabase } from './supabase';

export const EMPTY_STORE_SETTINGS: StoreSettings = {
  businessName: 'Patel Online Store',
  heroBadge: 'Natural wellness, delivered',
  heroTitle: 'Natural health products you can trust',
  heroDescription: 'Herbal and natural wellness products, sold with honest information and delivered across Malawi.',
  aboutText: 'Patel Online Store is a Malawian business that sells herbal and natural wellness products. We stock genuine products from known suppliers, explain clearly what is in them and how to use them, and deliver across the country.',
  addressLines: ['Blantyre, Malawi'],
  phone: '',
  whatsapp: '',
  email: '',
  logoUrl: '/patel-logo.svg',
  currencyCode: 'MWK',
  currencyName: 'Malawian Kwacha',
  deliveryZones: ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu', 'Mangochi', 'Dedza', 'Salima'],
  deliveryPromise: 'Delivery across Malawi',
  warrantyText: 'Genuine, sealed products',
  mapsUrl: '',
  paymentMethods: [
    {
      id: 'airtel',
      label: 'Airtel Money',
      logoUrl: '/airtel.jpg',
      accountLabel: 'Code',
      accountNumber: '',
      accountName: '',
      enabled: true,
    },
    {
      id: 'mpamba',
      label: 'TNM Mpamba',
      logoUrl: '/tnm.jpg',
      accountLabel: 'Code',
      accountNumber: '',
      accountName: '',
      enabled: true,
    },
    {
      id: 'bank',
      label: 'Bank Transfer',
      logoUrl: undefined,
      accountLabel: 'Account Number',
      accountNumber: '',
      accountName: '',
      instructions: '',
      enabled: true,
    },
  ],
};

interface StoreSettingsContextValue {
  settings: StoreSettings;
  isLoading: boolean;
  saveSettings: (settings: StoreSettings) => Promise<void>;
}

const StoreSettingsContext = createContext<StoreSettingsContextValue | null>(null);

function normalizeStoreSettings(value: unknown): StoreSettings {
  const saved = value && typeof value === 'object' ? value as Partial<StoreSettings> : {};
  return {
    ...EMPTY_STORE_SETTINGS,
    ...saved,
    businessName: saved.businessName || EMPTY_STORE_SETTINGS.businessName,
    heroBadge: saved.heroBadge || EMPTY_STORE_SETTINGS.heroBadge,
    heroTitle: saved.heroTitle || EMPTY_STORE_SETTINGS.heroTitle,
    heroDescription: saved.heroDescription || EMPTY_STORE_SETTINGS.heroDescription,
    addressLines: Array.isArray(saved.addressLines) ? saved.addressLines.filter(Boolean) : EMPTY_STORE_SETTINGS.addressLines,
    deliveryZones: Array.isArray(saved.deliveryZones) ? saved.deliveryZones.filter(Boolean) : EMPTY_STORE_SETTINGS.deliveryZones,
    deliveryPromise: saved.deliveryPromise || EMPTY_STORE_SETTINGS.deliveryPromise,
    warrantyText: saved.warrantyText || EMPTY_STORE_SETTINGS.warrantyText,
    aboutText: saved.aboutText || EMPTY_STORE_SETTINGS.aboutText,
    currencyCode: saved.currencyCode || EMPTY_STORE_SETTINGS.currencyCode,
    currencyName: saved.currencyName || EMPTY_STORE_SETTINGS.currencyName,
    mapsUrl: saved.mapsUrl ?? EMPTY_STORE_SETTINGS.mapsUrl,
    paymentMethods: Array.isArray(saved.paymentMethods) && saved.paymentMethods.length
      ? saved.paymentMethods.filter(Boolean)
      : EMPTY_STORE_SETTINGS.paymentMethods,
  };
}

export const StoreSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<StoreSettings>(EMPTY_STORE_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);

  const loadSettings = async () => {
    const { data, error } = await supabase
      .from('store_settings')
      .select('settings')
      .eq('id', 'default')
      .maybeSingle();
    if (!error && data?.settings) {
      setSettings(normalizeStoreSettings(data.settings));
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const value = useMemo<StoreSettingsContextValue>(() => ({
    settings,
    isLoading,
    saveSettings: async (nextSettings) => {
      const normalizedSettings = normalizeStoreSettings(nextSettings);
      const { error } = await supabase.from('store_settings').upsert({
        id: 'default',
        settings: normalizedSettings,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setSettings(normalizedSettings);
    },
  }), [settings, isLoading]);

  return <StoreSettingsContext.Provider value={value}>{children}</StoreSettingsContext.Provider>;
};

export function useStoreSettings(): StoreSettingsContextValue {
  const value = useContext(StoreSettingsContext);
  if (!value) throw new Error('useStoreSettings must be used inside StoreSettingsProvider');
  return value;
}

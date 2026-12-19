import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { IntlMessageFormat } from 'intl-messageformat';
import enMessages from '@locales/en.json';
import arMessages from '@locales/ar.json';

export type SupportedLocale = 'en' | 'ar';

const LOCALE_MAP: Record<SupportedLocale, Record<string, string>> = {
  en: enMessages,
  ar: arMessages,
};

const RTL_LOCALES = new Set<SupportedLocale>(['ar']);

interface I18nContextValue {
  locale: SupportedLocale;
  dir: 'ltr' | 'rtl';
  setLocale: (next: SupportedLocale) => void;
  t: (key: string, values?: Record<string, string | number | boolean | Date>) => string;
  formatDate: (iso: string) => string;
  formatNumber: (value: number) => string;
  formatCurrency: (usd: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function'
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<SupportedLocale>(() => {
    const saved = readStorage('breefer.locale');
    return saved === 'ar' ? 'ar' : 'en';
  });

  const dir: 'ltr' | 'rtl' = RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    writeStorage('breefer.locale', locale);
  }, [locale, dir]);

  const value = useMemo<I18nContextValue>(() => {
    const bundle = LOCALE_MAP[locale];

    const t = (key: string, values?: Record<string, string | number | boolean | Date>): string => {
      let template: string | undefined = bundle[key];
      if (template === undefined) {
        if (import.meta.env.DEV) {
          console.warn(
            `[i18n] Missing translation key "${key}" for locale "${locale}". Falling back to English.`,
          );
        }
        template = (enMessages as Record<string, string>)[key] ?? key;
      }
      try {
        const formatter = new IntlMessageFormat(template, locale);
        const formatted = formatter.format(values);
        return Array.isArray(formatted) ? formatted.join('') : String(formatted);
      } catch {
        return template;
      }
    };

    const dateFmt = new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    const numFmt = new Intl.NumberFormat(locale);
    const currencyFmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });

    return {
      locale,
      dir,
      setLocale,
      t,
      formatDate: (iso: string) => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
      },
      formatNumber: (n: number) => numFmt.format(n),
      formatCurrency: (usd: number) => currencyFmt.format(usd),
    };
  }, [locale, dir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}

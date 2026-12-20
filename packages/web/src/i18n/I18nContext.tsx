import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { IntlMessageFormat } from 'intl-messageformat';
import enMessages from '@locales/en.json';
import arMessages from '@locales/ar.json';
import languagesConfig from '@locales/languages.json';

export type SupportedLocale = string;

export interface LanguageOption {
  code: string;
  label: string;
  dir: 'ltr' | 'rtl';
}

interface LanguagesManifest {
  sourceLocale: string;
  languages: LanguageOption[];
}

const MANIFEST = languagesConfig as LanguagesManifest;
const SOURCE_LOCALE = MANIFEST.sourceLocale;
export const LANGUAGES: readonly LanguageOption[] = MANIFEST.languages;

const enBundle: Record<string, string> = enMessages;
const arBundle: Record<string, string> = arMessages;

const STATIC_MESSAGES: Record<string, Record<string, string>> = {
  en: enBundle,
  ar: arBundle,
};

const pendingLocales = new Map<string, Promise<Record<string, string>>>();

function sameLocale(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function findLanguage(code: string): LanguageOption | undefined {
  return LANGUAGES.find((language) => sameLocale(language.code, code));
}

async function fetchLocaleBundle(code: string): Promise<Record<string, string>> {
  const response = await fetch(`/locales/${encodeURIComponent(code)}.json`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Locale request failed with HTTP ${response.status}`);
  }
  const parsed: unknown = await response.json();
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Locale bundle is not a JSON object');
  }
  const messages: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === 'string') messages[key] = value;
  }
  return messages;
}

function loadLocaleBundle(code: string): Promise<Record<string, string>> {
  const existing = pendingLocales.get(code);
  if (existing) return existing;
  const pending = fetchLocaleBundle(code)
    .then((messages) => {
      pendingLocales.delete(code);
      return messages;
    })
    .catch((err: unknown) => {
      pendingLocales.delete(code);
      throw err;
    });
  pendingLocales.set(code, pending);
  return pending;
}

function detectInitialLocale(): string {
  const saved = readStorage('breefer.locale');
  if (saved && findLanguage(saved)) {
    return findLanguage(saved)!.code;
  }
  try {
    if (typeof navigator !== 'undefined') {
      const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
      for (const candidate of preferred) {
        if (!candidate) continue;
        const exact = findLanguage(candidate);
        if (exact) return exact.code;
        const base = candidate.split('-')[0];
        if (base) {
          const baseMatch = LANGUAGES.find((language) => sameLocale(language.code, base));
          if (baseMatch) return baseMatch.code;
        }
      }
    }
  } catch {
    // ignore navigator access issues
  }
  return SOURCE_LOCALE;
}

interface I18nContextValue {
  locale: SupportedLocale;
  sourceLocale: string;
  languages: readonly LanguageOption[];
  loadingLocale: string | null;
  dir: 'ltr' | 'rtl';
  setLocale: (next: string) => Promise<void>;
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
  const [locale, setLocaleState] = useState<string>(() => detectInitialLocale());
  const [loadingLocale, setLoadingLocale] = useState<string | null>(null);
  const [bundles, setBundles] = useState<Record<string, Record<string, string>>>(() => ({
    ...STATIC_MESSAGES,
  }));

  const activeLanguage = findLanguage(locale) ?? findLanguage(SOURCE_LOCALE);
  const dir: 'ltr' | 'rtl' = activeLanguage?.dir ?? 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    writeStorage('breefer.locale', locale);
  }, [locale, dir]);

  useEffect(() => {
    if (bundles[locale]) return;
    let active = true;
    setLoadingLocale(locale);
    loadLocaleBundle(locale)
      .then((messages) => {
        if (!active) return;
        setBundles((prev) => ({ ...prev, [locale]: messages }));
      })
      .catch((err: unknown) => {
        if (import.meta.env.DEV) {
          console.warn(`[i18n] Failed to load locale "${locale}".`, err);
        }
      })
      .finally(() => {
        if (active) setLoadingLocale((prev) => (prev === locale ? null : prev));
      });
    return () => {
      active = false;
    };
  }, [locale, bundles]);

  const setLocale = useCallback(
    async (next: string): Promise<void> => {
      const language = findLanguage(next);
      if (!language) return;
      setLocaleState(language.code);
      if (bundles[language.code]) return;
      setLoadingLocale(language.code);
      try {
        const messages = await loadLocaleBundle(language.code);
        setBundles((prev) => ({ ...prev, [language.code]: messages }));
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn(`[i18n] Failed to load locale "${language.code}".`, err);
        }
      } finally {
        setLoadingLocale((prev) => (prev === language.code ? null : prev));
      }
    },
    [bundles],
  );

  const value = useMemo<I18nContextValue>(() => {
    const bundle = bundles[locale] ?? bundles[SOURCE_LOCALE] ?? enBundle;

    const t = (key: string, values?: Record<string, string | number | boolean | Date>): string => {
      let template: string | undefined = bundle[key];
      if (template === undefined) {
        if (import.meta.env.DEV) {
          console.warn(
            `[i18n] Missing translation key "${key}" for locale "${locale}". Falling back to English.`,
          );
        }
        template = enBundle[key] ?? key;
      }
      try {
        const formatter = new IntlMessageFormat(template, locale);
        const formatted = formatter.format(values);
        return Array.isArray(formatted) ? formatted.join('') : String(formatted);
      } catch {
        return template;
      }
    };

    const safeLocale = (() => {
      try {
        return Intl.getCanonicalLocales(locale)[0] ?? SOURCE_LOCALE;
      } catch {
        return SOURCE_LOCALE;
      }
    })();
    const dateFmt = new Intl.DateTimeFormat(safeLocale, {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    const numFmt = new Intl.NumberFormat(safeLocale);
    const currencyFmt = new Intl.NumberFormat(safeLocale, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });

    return {
      locale,
      sourceLocale: SOURCE_LOCALE,
      languages: LANGUAGES,
      loadingLocale,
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
  }, [locale, dir, bundles, loadingLocale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}

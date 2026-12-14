import React, { createContext, useContext, useState } from 'react';
import { th } from '../i18n/th';
import { en } from '../i18n/en';

export type Locale = 'th' | 'en';
export type TranslationDict = typeof th | typeof en;

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  toggleLocale: () => void;
  t: TranslationDict;
  formatBangkokTime: (isoOrUnix: string | number | null | undefined, withDate?: boolean) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const saved = localStorage.getItem('dust-th-locale');
    return saved === 'en' ? 'en' : 'th';
  });

  const setLocale = (l: Locale) => {
    setLocaleState(l);
    localStorage.setItem('dust-th-locale', l);
    document.documentElement.lang = l;
  };

  const toggleLocale = () => setLocale(locale === 'th' ? 'en' : 'th');

  const t = locale === 'th' ? th : en;

  const formatBangkokTime = (
    isoOrUnix: string | number | null | undefined,
    withDate = true
  ): string => {
    if (isoOrUnix == null) return '—';
    const date =
      typeof isoOrUnix === 'number'
        ? new Date(isoOrUnix * 1000)
        : new Date(isoOrUnix);
    if (Number.isNaN(date.getTime())) return '—';

    return new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-GB', {
      timeZone: 'Asia/Bangkok',
      ...(withDate
        ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }
        : { hour: '2-digit', minute: '2-digit' }),
      hour12: false,
    }).format(date);
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t, formatBangkokTime }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

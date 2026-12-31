import type { ISODate, MonthKey } from './dates.js';

export type Locale = 'en' | 'ar';
export const intlLocale = (locale: Locale): string => (locale === 'ar' ? 'ar-EG' : 'en-EG');

export function formatMoney(amount: string | number, currency: string, locale: Locale, options: { compact?: boolean } = {}): string {
  const value = Number(amount);
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency', currency, currencyDisplay: locale === 'ar' ? 'symbol' : 'code',
    minimumFractionDigits: options.compact || Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: options.compact ? 1 : 2,
    ...(options.compact ? { notation: 'compact' as const } : {}),
  }).format(value);
}
export const formatMonth = (month: MonthKey, locale: Locale, style: 'long' | 'short' = 'long'): string =>
  new Intl.DateTimeFormat(intlLocale(locale), { month: style, year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
export const formatDate = (date: ISODate, locale: Locale): string =>
  new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
export const formatNumber = (value: number, locale: Locale): string => new Intl.NumberFormat(intlLocale(locale)).format(value);

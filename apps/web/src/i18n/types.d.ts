import type messages from '../messages/en.json';
/** Makes every translation key a compile-time check. */
declare module 'next-intl' {
  interface AppConfig { Locale: 'en' | 'ar'; Messages: typeof messages }
}

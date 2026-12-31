import type { Metadata, Viewport } from 'next';
import { Cairo, Inter } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { THEME_COOKIE } from '@/lib/constants';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const cairo = Cairo({ subsets: ['arabic', 'latin'], variable: '--font-cairo' });
const THEMES = ['dark', 'light', 'system'];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: { default: t('title'), template: '%s · Finora' }, description: t('description') };
}
export const viewport: Viewport = { themeColor: '#0B1220' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, cookieStore, headerStore] = await Promise.all([getLocale(), cookies(), headers()]);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const theme = cookieStore.get(THEME_COOKIE)?.value ?? 'dark';
  return (
    <html lang={locale} dir={dir} data-theme={THEMES.includes(theme) ? theme : 'dark'} className={`${inter.variable} ${cairo.variable}`} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider><Providers dir={dir} nonce={headerStore.get('x-nonce') ?? undefined}>{children}</Providers></NextIntlClientProvider>
      </body>
    </html>
  );
}

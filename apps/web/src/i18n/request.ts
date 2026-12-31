import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE } from '@/lib/constants';

export default getRequestConfig(async () => {
  const locale = (await cookies()).get(LOCALE_COOKIE)?.value === 'ar' ? 'ar' : 'en';
  const messages = (await import(`../messages/${locale}.json`) as { default: typeof import('../messages/en.json') }).default;
  return { locale, messages, timeZone: 'Africa/Cairo' };
});

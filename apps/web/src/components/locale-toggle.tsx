'use client';
import { Languages } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { useAppLocale } from '@/lib/hooks';
import { rememberLocale } from '@/lib/preferences';
import { Button } from './ui/button';

/** For visitors. Signed-in users change the language in the app, which also saves it to the account. */
export function LocaleToggle() {
  const t = useTranslations('common');
  const locale = useAppLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => { await rememberLocale(locale === 'ar' ? 'en' : 'ar'); router.refresh(); })}>{!pending && <Languages aria-hidden />}{t('otherLanguage')}</Button>;
}

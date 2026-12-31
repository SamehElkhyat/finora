'use client';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations('common');
  return <main role="alert" className="grid min-h-[60dvh] place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold">{t('crashTitle')}</h1><p className="mt-2 text-muted">{t('crashBody')}</p><Button className="mt-6" onClick={reset}>{t('retry')}</Button></div></main>;
}

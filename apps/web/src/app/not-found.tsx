import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';

export default async function NotFound() {
  const t = await getTranslations('common');
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-2xl font-semibold">{t('notFoundTitle')}</h1><p className="mt-2 text-muted">{t('notFoundBody')}</p><Button asChild className="mt-6"><Link href="/dashboard">{t('goHome')}</Link></Button></div></main>;
}

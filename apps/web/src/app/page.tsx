import { ArrowRight, CalendarRange, FlaskConical, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { LocaleToggle } from '@/components/locale-toggle';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

const FEATURES = [{ key: 'safe', icon: ShieldCheck }, { key: 'plan', icon: CalendarRange }, { key: 'simulate', icon: FlaskConical }, { key: 'advisor', icon: Sparkles }] as const;
const STEPS = ['one', 'two', 'three'] as const;
const LEDGER = ['balance', 'bills', 'reserve', 'goals'] as const;

export default async function Landing() {
  const t = await getTranslations('landing');
  const auth = await getTranslations('auth');
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6"><Logo /><div className="flex items-center gap-1 sm:gap-2"><LocaleToggle /><Button asChild variant="ghost" size="sm"><Link href="/login">{auth('login')}</Link></Button><Button asChild size="sm" className="hidden sm:inline-flex"><Link href="/register">{t('start')}</Link></Button></div></header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:pt-24">
          <div>
            <h1 className="text-4xl leading-[1.12] font-semibold tracking-tight sm:text-5xl rtl:leading-[1.35] rtl:tracking-normal">{t('title')}</h1>
            <p className="mt-5 max-w-xl text-lg text-muted">{t('body')}</p>
            <div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link href="/register">{t('start')}<ArrowRight className="rtl:rotate-180" /></Link></Button><Button asChild size="lg" variant="secondary"><a href="#how">{t('how')}</a></Button></div>
          </div>
          <figure className="card p-6 sm:p-8">
            <figcaption className="text-sm text-muted">{t('ledger.title')}</figcaption>
            <ol className="mt-4 divide-y">{LEDGER.map((key, i) => <li key={key} className="flex items-center gap-4 py-3.5"><span aria-hidden className="w-4 text-lg text-muted">{i === 0 ? '' : '−'}</span><span>{t(`ledger.${key}`)}</span></li>)}</ol>
            <p className="mt-2 flex items-center gap-4 rounded-xl bg-success/12 px-4 py-4 font-semibold text-success"><span aria-hidden className="w-4 text-lg">=</span>{t('ledger.safe')}</p>
          </figure>
        </section>
        <section className="border-y bg-panel"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6"><h2 className="max-w-xl text-2xl font-semibold">{t('featuresTitle')}</h2>
          <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">{FEATURES.map(({ key, icon: Icon }) => <div key={key} className="flex gap-4"><Icon className="mt-0.5 size-6 shrink-0 text-primary-text" aria-hidden /><div><h3 className="font-semibold">{t(`features.${key}.title`)}</h3><p className="mt-1.5 text-muted">{t(`features.${key}.body`)}</p></div></div>)}</div></div></section>
        <section id="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6"><h2 className="text-2xl font-semibold">{t('how')}</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">{STEPS.map((key, i) => <li key={key} className="border-t pt-5"><span className="nums text-sm text-muted">{i + 1}</span><h3 className="mt-1 font-semibold">{t(`steps.${key}.title`)}</h3><p className="mt-1.5 text-muted">{t(`steps.${key}.body`)}</p></li>)}</ol></section>
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6"><div className="card flex flex-wrap items-center justify-between gap-6 p-8"><div className="max-w-xl"><h2 className="text-xl font-semibold">{t('ctaTitle')}</h2><p className="mt-1.5 text-muted">{t('ctaBody')}</p></div><Button asChild size="lg"><Link href="/register">{t('start')}</Link></Button></div></section>
      </main>
      <footer className="border-t"><p className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted sm:px-6">{t('disclaimer')}</p></footer>
    </>
  );
}

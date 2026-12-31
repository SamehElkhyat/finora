'use client';
import type { InsightDto, ObligationDto, OverviewDto } from '@finora/contracts';
import { ArrowRight, CalendarClock, ChevronDown, Plus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { BarPlot, ChartFrame } from '@/components/charts';
import { CategoryBars } from '@/components/charts/category-bars';
import { useQuickAdd } from '@/components/shell/app-shell';
import { Button } from '@/components/ui/button';
import { Badge, Card, Loaded, Meter, Skeleton, Stat } from '@/components/ui/display';
import { InsightList } from '@/features/reports/insight-list';
import { ACTION_TONE } from '@/features/planning/tones';
import { PayDialog } from '@/features/records/pay-dialog';
import { cn } from '@/lib/cn';
import { useFormat, useToday } from '@/lib/hooks';
import { useMe, useOverview, useProfile } from '@/lib/queries';

const More = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium whitespace-nowrap text-primary-text hover:underline">{children}<ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden /></Link>;
const FORECAST_MONTHS = 6;

export function Dashboard() {
  const t = useTranslations('dashboard');
  const { data: me } = useMe();
  const query = useOverview();
  const quickAdd = useQuickAdd();
  const today = useToday();
  const { locale } = useFormat();
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const longDate = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${today}T00:00:00Z`));
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight rtl:tracking-normal">{me ? t(part, { name: me.fullName.split(' ')[0] ?? '' }) : t('title')}</h1><p className="mt-1 text-muted">{longDate}</p></div><Button onClick={() => quickAdd('transaction')}><Plus />{t('addTransaction')}</Button></header>
      <Loaded query={query} skeleton={<div className="grid gap-5"><Skeleton className="h-52" /><div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div></div>}>{(overview) => <Overview data={overview} />}</Loaded>
    </>
  );
}
export function Overview({ data }: { data: OverviewDto }) {
  const t = useTranslations('dashboard');
  const { money, month } = useFormat();
  const forecast = data.forecast.slice(0, FORECAST_MONTHS);
  const series = [{ key: 'income', label: t('income'), color: 'var(--chart-1)' }, { key: 'committed', label: t('committed'), color: 'var(--chart-2)' }];
  const committed = (m: OverviewDto['forecast'][number]) => Number(m.obligations) + Number(m.contributions);
  const { budgetRemaining } = data.month;
  return (
    <div className="grid gap-5">
      <SetupProgress />
      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]"><SafeToSpend data={data} /><Advice data={data} /></div>
      <section aria-label={t('thisMonth')} className="card grid grid-cols-2 gap-x-4 gap-y-6 p-5 lg:grid-cols-4">
        <Stat label={t('balance')} value={money(data.position.actualBalance)} hint={t('endOfMonth', { amount: money(data.position.projectedEndOfMonth) })} tone={Number(data.position.actualBalance) < 0 ? 'bad' : undefined} />
        <Stat label={t('monthIncome')} value={money(data.month.income)} hint={t('ofExpected', { amount: money(data.position.income.total) })} /><Stat label={t('monthExpenses')} value={money(data.month.expenses)} hint={t('essentialPart', { amount: money(data.month.essential) })} />
        <Stat label={t('budgetLeft')} value={budgetRemaining === null ? t('noBudget') : money(budgetRemaining)} hint={budgetRemaining === null ? undefined : t('ofBudget', { amount: money(data.month.budgeted) })} tone={Number(budgetRemaining) < 0 ? 'bad' : undefined} />
      </section>
      {data.excludedCurrencies.length > 0 && <p className="text-sm text-muted">{t('excluded', { currencies: data.excludedCurrencies.join(', ') })}</p>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Upcoming bills={data.upcoming} />
          <ChartFrame title={t('overview')} description={t('overviewBody')} series={series} columns={[t('month'), ...series.map((s) => s.label), t('projected')]} rows={forecast.map((m) => [month(m.month), money(m.income), money(committed(m)), money(m.endBalance)])}><BarPlot series={series} data={forecast.map((m) => ({ label: month(m.month, 'short'), income: Number(m.income), committed: committed(m) }))} /></ChartFrame>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card title={t('smartPlan')} action={<More href="/plan">{t('openPlan')}</More>}>{data.nextPurchases.length ? <ul className="divide-y">{data.nextPurchases.map((i) => <li key={i.itemId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0 flex-1"><p className="truncate font-medium">{i.name}</p><p className="text-sm text-muted">{i.month ? month(i.month) : t('notScheduled')}</p></div><PlanBadge action={i.action} /><span className="money font-medium">{money(i.price)}</span></li>)}</ul> : <Quiet text={t('noPlan')} href="/shopping" action={t('makePlan')} />}</Card>
          <Card title={t('goals')} action={<More href="/goals">{t('allGoals')}</More>}>{data.goals.length ? <ul className="grid gap-4">{data.goals.slice(0, 4).map((g) => { const progress = g.projection?.progress ?? 100; return <li key={g.id}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate font-medium">{g.name}</span><span className="text-muted"><span className="money text-foreground">{money(g.savedAmount)}</span> / <span className="money">{money(g.targetAmount)}</span></span></div><Meter value={progress} label={g.name} tone={progress >= 100 ? 'good' : 'info'} /></li>; })}</ul> : <Quiet text={t('noGoals')} href="/goals" action={t('addGoal')} />}</Card>
          <Card title={t('categories')} description={t('categoriesBody')} action={<More href="/insights">{t('reports')}</More>}>{data.categories.some((c) => Number(c.amount) > 0) ? <CategoryBars rows={data.categories} limit={7} /> : <Quiet text={t('noSpending')} />}</Card>
          <Insights insights={data.insights} />
        </div>
      </div>
    </div>
  );
}
function PlanBadge({ action }: { action: OverviewDto['nextPurchases'][number]['action'] }) {
  const actions = useTranslations('enums.action');
  return <span className="hidden sm:block"><Badge tone={ACTION_TONE[action]}>{actions(action)}</Badge></span>;
}
const Quiet = ({ text, href, action }: { text: string; href?: string; action?: string }) => <div className="py-4 text-sm text-muted"><p>{text}</p>{href && action && <p className="mt-2"><More href={href}>{action}</More></p>}</div>;

const PARTS = ['essentialObligations', 'otherObligations', 'reserveFromSpendable', 'goalEarmarks', 'savingsCommitments', 'committedPurchases'] as const;
function SafeToSpend({ data }: { data: OverviewDto }) {
  const t = useTranslations('dashboard.safe');
  const { money, date } = useFormat();
  const [open, setOpen] = useState(false);
  const { amount, shortfall, protectedUntil, breakdown } = data.position.safeToSpend;
  const isShort = Number(shortfall) > 0;
  return (
    <section className={cn('card relative overflow-hidden p-6', isShort ? 'border-danger/45' : 'bg-[radial-gradient(120%_140%_at_0%_0%,color-mix(in_srgb,var(--primary)_20%,transparent),transparent_60%)]')}>
      <h2 className="text-sm text-muted">{t('title')}</h2>
      <p className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl rtl:tracking-normal"><span className="whitespace-nowrap" style={{ unicodeBidi: 'isolate' }}>{money(amount)}</span></p>
      <p className={cn('mt-3 max-w-md text-sm', isShort ? 'text-danger' : 'text-muted')}>{isShort ? t('short', { amount: money(shortfall), date: date(protectedUntil) }) : t('body', { date: date(protectedUntil) })}</p>
      <Button variant="ghost" size="sm" className="-ms-3 mt-3" aria-expanded={open} onClick={() => setOpen(!open)}>{t('how')}<ChevronDown className={cn('transition-transform duration-150', open && 'rotate-180')} /></Button>
      {open && <dl className="mt-2 grid gap-1.5 border-t pt-4 text-sm"><div className="flex justify-between gap-4"><dt>{t('spendableFunds')}</dt><dd className="money font-medium">{money(breakdown.spendableFunds)}</dd></div>{PARTS.filter((key) => Number(breakdown[key]) > 0).map((key) => <div key={key} className="flex justify-between gap-4 text-muted"><dt>{t(key)}</dt><dd className="money">−{money(breakdown[key])}</dd></div>)}{Number(breakdown.reserveCoveredBySavings) > 0 && <p className="mt-1 text-xs text-muted">{t('reserveCovered', { amount: money(breakdown.reserveCoveredBySavings) })}</p>}</dl>}
    </section>
  );
}
function Advice({ data }: { data: OverviewDto }) {
  const t = useTranslations('dashboard');
  const actions = useTranslations('enums.action');
  const { message } = useFormat();
  const { action } = data.recommendation;
  return (
    <section className="card flex flex-col p-6"><h2 className="flex items-center gap-2 text-sm text-muted"><Sparkles className="size-4 text-accent" aria-hidden />{t('advice')}</h2><p className="mt-3 text-lg font-medium text-pretty">{message(data.recommendation)}</p>{action && <p className="mt-3"><Badge tone={ACTION_TONE[action]}>{actions(action)}</Badge></p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-5"><Button asChild size="sm" variant="secondary"><Link href="/advisor">{t('ask')}</Link></Button><Button asChild size="sm" variant="ghost"><Link href="/simulator">{t('try')}</Link></Button></div></section>
  );
}
function Upcoming({ bills }: { bills: ObligationDto[] }) {
  const t = useTranslations('dashboard');
  const expenses = useTranslations('expenses');
  const { money, date } = useFormat();
  const [paying, setPaying] = useState<ObligationDto | null>(null);
  return (
    <Card title={t('upcoming')} action={<More href="/expenses">{t('allBills')}</More>}>
      {bills.length ? <ul className="divide-y">{bills.slice(0, 5).map((b) => <li key={b.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><CalendarClock className={cn('size-4 shrink-0', b.isOverdue ? 'text-danger' : 'text-muted')} aria-hidden /><div className="min-w-0 flex-1"><p className="truncate font-medium">{b.name}</p><p className="text-sm text-muted">{date(b.dueDate)} {b.isOverdue && <Badge tone="bad">{expenses('overdue')}</Badge>}</p></div><span className="money font-medium">{money(b.amount)}</span><Button size="sm" variant="secondary" onClick={() => setPaying(b)}>{expenses('pay')}</Button></li>)}</ul> : <Quiet text={t('noBills')} href="/expenses" action={t('addBill')} />}
      {paying && <PayDialog obligation={paying} onClose={() => setPaying(null)} />}
    </Card>
  );
}
function Insights({ insights }: { insights: InsightDto[] }) {
  const t = useTranslations('dashboard');
  return <Card title={t('insights')} action={<More href="/insights">{t('allInsights')}</More>}>{insights.length ? <InsightList insights={insights.slice(0, 4)} /> : <Quiet text={t('noInsights')} />}</Card>;
}
const SETUP_LINKS = { income: '/budget', balance: '/settings?tab=accounts', expenses: '/expenses', reserve: '/settings?tab=planning', goal: '/goals', budget: '/budget' };
/** Shows what still limits the accuracy of the figures, and where to add it. */
function SetupProgress() {
  const t = useTranslations('dashboard.setup');
  const { percent } = useFormat();
  const { data } = useProfile();
  if (!data || data.completeness.missing.length === 0) return null;
  const { percent: done, missing } = data.completeness;
  return (
    <section className="card flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4"><div className="min-w-48 flex-1"><p className="text-sm font-medium">{t('title', { percent: percent(done / 100) })}</p><Meter className="mt-2 max-w-sm" value={done} label={t('title', { percent: percent(done / 100) })} /></div><ul className="flex flex-wrap gap-2">{missing.map((key) => <li key={key}><Button asChild size="sm" variant="secondary"><Link href={SETUP_LINKS[key]}><Plus />{t(key)}</Link></Button></li>)}</ul></section>
  );
}

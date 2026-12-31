'use client';
import { addMonths, monthOf } from '@finora/financial-domain';
import { ChartNoAxesColumn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BarPlot, ChartFrame, LinePlot } from '@/components/charts';
import { CategoryBars } from '@/components/charts/category-bars';
import { Badge, Card, EmptyState, Loaded, PageHeader, Stat, Tabs } from '@/components/ui/display';
import { HEALTH_TONE } from '@/features/planning/tones';
import { useFormat, useToday } from '@/lib/hooks';
import { useInsights, useMonthlyReport, useOverview, useReport } from '@/lib/queries';
import { InsightList } from './insight-list';

const RANGES = ['current', 'previous', 'three', 'six', 'year', 'custom'] as const;
type Range = (typeof RANGES)[number];

export function ReportsPage() {
  const t = useTranslations('reports');
  const current = monthOf(useToday());
  const [range, setRange] = useState<Range>('six');
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const previous = addMonths(current, -1);
  const [from, to] = { current: [current, current], previous: [previous, previous], three: [addMonths(current, -2), current], six: [addMonths(current, -5), current], year: [addMonths(current, -11), current], custom: [custom?.from ?? addMonths(current, -2), custom?.to ?? current] }[range] as [string, string];
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Tabs value={range} onChange={setRange} label={t('range')} options={RANGES.map((value) => ({ value, label: t(`ranges.${value}`) }))} /></PageHeader>
      {range === 'custom' && <div className="mb-5 flex flex-wrap gap-3"><label className="grid gap-1 text-sm">{t('from')}<input type="month" className="field" value={from} max={to} onChange={(e) => { if (e.target.value) setCustom({ from: e.target.value, to }); }} /></label><label className="grid gap-1 text-sm">{t('to')}<input type="month" className="field" value={to} min={from} onChange={(e) => { if (e.target.value) setCustom({ from, to: e.target.value }); }} /></label></div>}
      <div className="grid gap-5"><InsightsAndHealth />{from > to ? <p role="alert" className="text-sm text-danger">{t('badRange')}</p> : from === to ? <MonthReport month={from} /> : <RangeReport from={from} to={to} />}</div>
    </>
  );
}
function InsightsAndHealth() {
  const t = useTranslations('reports');
  const statuses = useTranslations('enums.health');
  const { message } = useFormat();
  const insights = useInsights();
  const overview = useOverview();
  return (
    <>
      <Card title={t('insights')}><Loaded query={insights}>{(list) => list.length ? <InsightList insights={list} /> : <p className="text-sm text-muted">{t('noInsights')}</p>}</Loaded></Card>
      <Card title={t('health')} description={t('healthBody')}><Loaded query={overview}>{(data) => <ul className="grid gap-x-12 gap-y-4 lg:grid-cols-2">{data.health.map((h) => <li key={h.key} className="flex items-start justify-between gap-4 text-sm"><div><p className="font-medium">{t(`indicator.${h.key}`)}</p><p className="text-muted">{message(h.explanation)}</p></div><Badge tone={HEALTH_TONE[h.status]}>{statuses(h.status)}</Badge></li>)}</ul>}</Loaded></Card>
    </>
  );
}
function MonthReport({ month }: { month: string }) {
  const t = useTranslations('reports');
  const query = useMonthlyReport(month);
  const format = useFormat();
  const { money } = format;
  return (
    <Loaded query={query}>{(r) => {
      const before = (value: string) => t('previousMonth', { amount: money(value) });
      return (
        <><Card title={format.month(r.month)}><div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
          <Stat label={t('income')} value={money(r.income)} hint={before(r.previous.income)} /><Stat label={t('expenses')} value={money(r.expenses)} hint={before(r.previous.expenses)} /><Stat label={t('net')} value={money(r.net)} hint={before(r.previous.net)} tone={Number(r.net) < 0 ? 'bad' : undefined} /><Stat label={t('saved')} value={money(r.saved)} hint={before(r.previous.saved)} />
          <Stat label={t('essential')} value={money(r.essential)} hint={before(r.previous.essential)} /><Stat label={t('optional')} value={money(r.discretionary)} hint={before(r.previous.discretionary)} /><Stat label={t('budgetUsed')} value={money(r.budgetSpent)} hint={t('ofBudget', { amount: money(r.budgeted) })} /><Stat label={t('closing')} value={money(r.closingBalance)} />
        </div></Card><Categories rows={r.categories} /></>);
    }}</Loaded>
  );
}
const Categories = ({ rows }: { rows: Parameters<typeof CategoryBars>[0]['rows'] }) => {
  const t = useTranslations('reports');
  return <Card title={t('categories')}>{rows.some((r) => Number(r.amount) > 0) ? <CategoryBars rows={rows} limit={10} /> : <p className="text-sm text-muted">{t('noSpending')}</p>}</Card>;
};
function RangeReport({ from, to }: { from: string; to: string }) {
  const t = useTranslations('reports');
  const query = useReport(from, to);
  const { money, month, date } = useFormat();
  const flow = [{ key: 'income', label: t('income'), color: 'var(--chart-1)' }, { key: 'expenses', label: t('expenses'), color: 'var(--chart-2)' }];
  const split = [{ key: 'essential', label: t('essential'), color: 'var(--chart-1)' }, { key: 'discretionary', label: t('optional'), color: 'var(--chart-3)' }];
  const budget = [{ key: 'budgeted', label: t('budgeted'), color: 'var(--chart-5)' }, { key: 'budgetSpent', label: t('budgetUsed'), color: 'var(--chart-2)' }];
  const saved = [{ key: 'saved', label: t('saved'), color: 'var(--chart-4)' }];
  return (
    <Loaded query={query}>{(r) => {
      if (r.months.every((m) => Number(m.income) === 0 && Number(m.expenses) === 0)) return <div className="card"><EmptyState icon={ChartNoAxesColumn} title={t('emptyTitle')} body={t('emptyBody')} /></div>;
      type Key = 'income' | 'expenses' | 'essential' | 'discretionary' | 'budgeted' | 'budgetSpent' | 'saved';
      const chart = (series: { key: string; label: string }[]) => ({ columns: [t('month'), ...series.map((s) => s.label)], rows: r.months.map((m) => [month(m.month), ...series.map((s) => money(m[s.key as Key]))]) });
      const data = r.months.map((m) => ({ label: month(m.month, 'short'), income: Number(m.income), expenses: Number(m.expenses), essential: Number(m.essential), discretionary: Number(m.discretionary), budgeted: Number(m.budgeted), budgetSpent: Number(m.budgetSpent), saved: Number(m.saved) }));
      const none = (keys: Key[], text: string) => (r.months.every((m) => keys.every((key) => Number(m[key]) === 0)) ? text : undefined);
      return (
        <>
          <Card title={t('totals')}><div className="grid grid-cols-2 gap-5 md:grid-cols-4"><Stat label={t('income')} value={money(r.totals.income)} /><Stat label={t('expenses')} value={money(r.totals.expenses)} /><Stat label={t('net')} value={money(r.totals.net)} tone={Number(r.totals.net) < 0 ? 'bad' : undefined} /><Stat label={t('saved')} value={money(r.totals.saved)} /></div></Card>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <ChartFrame title={t('flow')} series={flow} {...chart(flow)}><BarPlot data={data} series={flow} /></ChartFrame><Categories rows={r.categories} />
            <ChartFrame title={t('split')} series={split} {...chart(split)}><BarPlot data={data} series={split} /></ChartFrame><ChartFrame empty={none(['budgeted'], t('noBudgets'))} title={t('budgetChart')} series={budget} {...chart(budget)}><BarPlot data={data} series={budget} /></ChartFrame>
            <ChartFrame empty={none(['saved'], t('noSavings'))} title={t('savedChart')} series={saved} {...chart(saved)}><LinePlot data={data} series={saved} /></ChartFrame>
            <Card title={t('purchases')}>{r.purchases.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-muted"><th scope="col" className="py-2 text-start font-medium">{t('item')}</th><th scope="col" className="px-3 py-2 text-end font-medium">{t('planned')}</th><th scope="col" className="py-2 text-end font-medium">{t('actual')}</th></tr></thead><tbody className="divide-y">{r.purchases.map((p) => <tr key={`${p.name}${p.date}`}><td className="py-2.5">{p.name}<span className="block text-xs text-muted">{date(p.date)}{p.plannedMonth && ` · ${t('plannedFor', { month: month(p.plannedMonth) })}`}</span></td><td className="px-3 py-2.5 text-end"><span className="money">{money(p.planned)}</span></td><td className="py-2.5 text-end"><span className="money">{money(p.actual)}</span></td></tr>)}</tbody></table></div> : <p className="text-sm text-muted">{t('noPurchases')}</p>}</Card>
          </div>
        </>);
    }}</Loaded>
  );
}

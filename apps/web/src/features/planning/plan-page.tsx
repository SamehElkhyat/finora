'use client';
import { addMonths, money as decimal, monthOf } from '@finora/financial-domain';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, Card, Meter, PageHeader, Stat, Tabs } from '@/components/ui/display';
import { useFormat, useToday } from '@/lib/hooks';
import { PlanGate, RecalculateButton } from './plan-gate';
import { PlanItem } from './plan-item';

const RANGES = ['current', 'next', 'three', 'six', 'custom'] as const;
type Range = (typeof RANGES)[number];

export function PlanPage() {
  const t = useTranslations('plan');
  const { money, month } = useFormat();
  const current = monthOf(useToday());
  const [range, setRange] = useState<Range>('three');
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const bounds = { current: [current, current], next: [addMonths(current, 1), addMonths(current, 1)], three: [current, addMonths(current, 2)], six: [current, addMonths(current, 5)], custom: [custom?.from ?? current, custom?.to ?? addMonths(current, 11)] }[range];
  const [from = current, to = current] = bounds;
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Tabs value={range} onChange={setRange} label={t('range')} options={RANGES.map((value) => ({ value, label: t(`ranges.${value}`) }))} /></PageHeader>
      <PlanGate>{(plan) => {
        const months = plan.months.filter((m) => m.month >= from && m.month <= to);
        const unplaced = plan.items.filter((i) => !i.month || i.decision === 'REJECTED');
        const options = plan.months.map((m) => <option key={m.month} value={m.month}>{month(m.month)}</option>);
        return (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              {range === 'custom' ? <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm">{t('from')}<select className="field" value={from} onChange={(e) => setCustom({ from: e.target.value, to: e.target.value > to ? e.target.value : to })}>{options}</select></label><label className="grid gap-1 text-sm">{t('to')}<select className="field" value={to} onChange={(e) => setCustom({ from: e.target.value < from ? e.target.value : from, to: e.target.value })}>{options}</select></label></div> : <span />}
              <RecalculateButton plan={plan} />
            </div>
            {months.map((m) => {
              const items = plan.items.filter((i) => i.month === m.month && i.decision !== 'REJECTED');
              const saving = plan.items.filter((i) => i.decision !== 'REJECTED' && i.month !== m.month && i.fundingSchedule.some((s) => s.month === m.month && Number(s.amount) > 0));
              const isOver = decimal(m.left).isNegative();
              return (
                <Card key={m.month} title={month(m.month)} action={isOver ? <Badge tone="bad">{t('overCapacity')}</Badge> : undefined}>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4"><Stat label={t('capacity')} value={money(m.capacity)} /><Stat label={t('setAside')} value={money(m.allocated)} /><Stat label={t('left')} value={money(m.left)} tone={isOver ? 'bad' : undefined} /><Stat label={t('buying')} value={money(m.purchases)} /></div>
                  <Meter className="mt-4" value={Number(m.capacity) > 0 ? (Number(m.allocated) / Number(m.capacity)) * 100 : 0} tone={isOver ? 'bad' : 'info'} label={t('setAside')} />
                  {items.length > 0 ? <div className="mt-5 divide-y border-t pt-4">{items.map((i) => <PlanItem key={i.itemId} item={i} plan={plan} />)}</div> : <p className="mt-5 border-t pt-4 text-sm text-muted">{t('nothing')}</p>}
                  {saving.length > 0 && <div className="mt-4 border-t pt-4"><p className="text-sm font-medium">{t('savingFor')}</p><ul className="mt-2 grid gap-1 text-sm text-muted">{saving.map((i) => <li key={i.itemId} className="flex justify-between gap-4"><span>{i.name}</span><span className="money text-foreground">{money(i.fundingSchedule.find((s) => s.month === m.month)?.amount ?? '0')}</span></li>)}</ul></div>}
                </Card>);
            })}
            {unplaced.length > 0 && <Card title={t('unplaced')} description={t('unplacedBody')}><div className="divide-y">{unplaced.map((i) => <PlanItem key={i.itemId} item={i} plan={plan} detailed />)}</div></Card>}
            {plan.items.length === 0 && <p className="text-center text-sm text-muted">{t('emptyPlan')} <Link href="/wishlist" className="font-medium text-primary-text hover:underline">{t('openWishlist')}</Link></p>}
          </div>);
      }}</PlanGate>
    </>
  );
}

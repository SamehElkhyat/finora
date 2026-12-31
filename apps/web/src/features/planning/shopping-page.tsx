'use client';
import { CLASSIFICATIONS, wishlistItemSchema } from '@finora/contracts';
import type { PurchaseEvaluation } from '@finora/financial-domain';
import { Heart, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BarPlot, ChartFrame } from '@/components/charts';
import { DateField, Form, MoneyField, SelectField, SliderField, TextField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, PageHeader } from '@/components/ui/display';
import { api } from '@/lib/api';
import { useAction, useFormat } from '@/lib/hooks';
import { EvaluationView } from './evaluation';
import { PlanGate, RecalculateButton } from './plan-gate';
import { PlanItem } from './plan-item';

export function ShoppingPage() {
  const t = useTranslations('shopping');
  const { money, month } = useFormat();
  const series = [{ key: 'capacity', label: t('capacity'), color: 'var(--chart-1)' }, { key: 'allocated', label: t('allocated'), color: 'var(--chart-2)' }];
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Button asChild variant="secondary"><Link href="/wishlist"><Heart />{t('wishlist')}</Link></Button><Button asChild variant="secondary"><Link href="/plan">{t('byMonth')}</Link></Button></PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0"><PlanGate>{(plan) => (
          <div className="grid gap-5">
            <Card title={t('order')} description={t('orderBody')} action={<RecalculateButton plan={plan} />}>{plan.items.length ? <div className="divide-y">{plan.items.map((i) => <PlanItem key={i.itemId} item={i} plan={plan} detailed />)}</div> : <EmptyState icon={ShoppingBag} title={t('emptyTitle')} body={t('emptyBody')}><Button asChild><Link href="/wishlist">{t('wishlist')}</Link></Button></EmptyState>}</Card>
            <ChartFrame title={t('chart')} description={t('chartBody')} series={series} columns={[t('month'), ...series.map((s) => s.label)]} rows={plan.months.map((m) => [month(m.month), money(m.capacity), money(m.allocated)])}>
              <BarPlot series={series} data={plan.months.map((m) => ({ label: month(m.month, 'short'), capacity: Number(m.capacity), allocated: Number(m.allocated) }))} /></ChartFrame>
          </div>)}</PlanGate></div>
        <Evaluator />
      </div>
    </>
  );
}
function Evaluator() {
  const t = useTranslations('shopping');
  const form = useTranslations('wishlist');
  const classes = useTranslations('enums.classification');
  const [result, setResult] = useState<{ evaluation: PurchaseEvaluation; item: unknown } | null>(null);
  // A plain request, not useAction: checking a price changes nothing, so nothing needs refetching.
  const save = useAction((item: unknown) => api.post('/wishlist', item), { success: form('saved'), onSuccess: () => setResult(null) });
  return (
    <Card title={t('check')} description={t('checkBody')}>
      <Form schema={wishlistItemSchema} submit={t('evaluate')} defaults={{ name: '', price: '', classification: 'IMPORTANT', necessity: 50, urgency: 50, personalImportance: 50, postponementImpact: 30, neededBy: null, monthlyPriceChangePercent: 0 }} onSubmit={async (item) => setResult({ item, evaluation: await api.post<PurchaseEvaluation>('/financial-engine/evaluate-purchase', item) })}>
        <TextField name="name" label={form('name')} /><div className="grid grid-cols-2 gap-3"><MoneyField name="price" label={form('price')} /><SelectField name="classification" label={form('classification')} options={CLASSIFICATIONS.map((value) => ({ value, label: classes(value) }))} /></div>
        <DateField name="neededBy" label={form('neededBy')} /><SliderField name="necessity" label={form('necessity')} /><SliderField name="urgency" label={form('urgency')} />
      </Form>
      {result && <div role="status" className="mt-6 border-t pt-5"><EvaluationView evaluation={result.evaluation} /><Button className="mt-4 w-full" variant="secondary" loading={save.isPending} onClick={() => save.mutate(result.item)}><Heart />{t('addToWishlist')}</Button></div>}
    </Card>
  );
}

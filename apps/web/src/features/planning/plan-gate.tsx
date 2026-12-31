'use client';
import type { PurchasePlanDto } from '@finora/contracts';
import { CalendarRange, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState, Loaded } from '@/components/ui/display';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { usePlan } from '@/lib/queries';

/** Shared by the planner and the monthly plan: no plan yet, an outdated plan, or a ready one. */
export function PlanGate({ children }: { children: (plan: PurchasePlanDto) => ReactNode }) {
  const t = useTranslations('plan');
  const query = usePlan();
  const generate = useAction(() => api.post<PurchasePlanDto>('/purchase-plans/generate'), { success: t('ready') });
  return (
    <Loaded query={query}>{({ plan }) => !plan ? (
      <div className="card"><EmptyState icon={CalendarRange} title={t('noneTitle')} body={t('noneBody')}><Button loading={generate.isPending} onClick={() => generate.mutate()}>{t('generate')}</Button></EmptyState></div>
    ) : (
      <>
        {plan.isStale && <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm"><p>{t('stale')}</p><RecalculateButton plan={plan} /></div>}
        {children(plan)}
      </>)}</Loaded>
  );
}
export function RecalculateButton({ plan }: { plan: PurchasePlanDto }) {
  const t = useTranslations('plan');
  const run = useAction(() => api.post(`/purchase-plans/${plan.id}/recalculate`), { success: t('ready') });
  return <Button size="sm" variant="secondary" loading={run.isPending} onClick={() => run.mutate()}>{!run.isPending && <RefreshCw />}{t('recalculate')}</Button>;
}

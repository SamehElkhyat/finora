'use client';
import { positiveAmountSchema, type PlanItemDto, type PlanDecisionInput, type PurchasePlanDto } from '@finora/contracts';
import { Check, Ellipsis, Lock, LockOpen, RotateCcw, ShoppingCart, SlidersHorizontal, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { z } from 'zod';
import { Form, MoneyField, SelectField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/display';
import { Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useFormat } from '@/lib/hooks';
import { PurchaseDialog } from './purchase-dialog';
import { ACTION_TONE, PLAN_TONE } from './tones';

const adjustSchema = z.object({ month: z.string().nullable(), monthlyLimit: positiveAmountSchema.nullable() });

/** One planned purchase with every decision the user can take on it. */
export function PlanItem({ item, plan, detailed }: { item: PlanItemDto; plan: PurchasePlanDto; detailed?: boolean }) {
  const t = useTranslations('plan');
  const common = useTranslations('common');
  const actions = useTranslations('enums.action');
  const statuses = useTranslations('enums.planStatus');
  const { money, month, message, number } = useFormat();
  const [dialog, setDialog] = useState<'adjust' | 'buy' | null>(null);
  const close = () => setDialog(null);
  const decide = useAction((body: PlanDecisionInput) => api.patch(`/purchase-plans/${plan.id}/items/${item.id}`, body), { success: t('updated') });
  const isRejected = item.decision === 'REJECTED';
  return (
    <article className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-44 flex-1"><h3 className="font-medium break-words">{item.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{item.status === 'SCHEDULED' ? <Badge tone={ACTION_TONE[item.action]}>{actions(item.action)}</Badge> : <Badge tone={PLAN_TONE[item.status]}>{statuses(item.status)}</Badge>}{item.decision === 'ACCEPTED' && <Badge tone="good"><Check className="size-3" aria-hidden />{t('accepted')}</Badge>}{item.isLocked && <Badge><Lock className="size-3" aria-hidden />{t('locked')}</Badge>}{item.month && detailed && <span className="text-sm text-muted">{month(item.month)}</span>}</div></div>
        <div className="text-end"><p className="money font-medium">{money(item.price)}</p>{!isRejected && Number(item.monthlySaving) > 0 && item.fundingSchedule.length > 1 && <p className="text-sm text-muted">{t('perMonth', { amount: money(item.monthlySaving) })}</p>}</div>
        <div className="flex items-center gap-1">
          {!isRejected && item.month && item.decision !== 'ACCEPTED' && <Button size="sm" loading={decide.isPending} onClick={() => decide.mutate({ decision: 'ACCEPTED' })}>{t('accept')}</Button>}
          {isRejected && <Button size="sm" variant="secondary" loading={decide.isPending} onClick={() => decide.mutate({ decision: 'SUGGESTED', month: null })}><RotateCcw />{t('restore')}</Button>}
          {!isRejected && <Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: item.name })}><Ellipsis /></Button>}>
            <MenuItem onSelect={() => setDialog('adjust')}><SlidersHorizontal />{t('adjust')}</MenuItem>{item.month && <MenuItem onSelect={() => decide.mutate({ isLocked: !item.isLocked })}>{item.isLocked ? <LockOpen /> : <Lock />}{item.isLocked ? t('unlock') : t('lock')}</MenuItem>}<MenuItem onSelect={() => setDialog('buy')}><ShoppingCart />{t('markBought')}</MenuItem><MenuItem danger onSelect={() => decide.mutate({ decision: 'REJECTED' })}><X />{t('reject')}</MenuItem></Menu>}
        </div>
      </div>
      <ul className="mt-2 grid gap-1 text-sm text-muted">{(detailed ? item.reasons : item.reasons.slice(-1)).map((m) => <li key={m.code}>{message(m)}</li>)}</ul>
      {detailed && !isRejected && (item.fundingSchedule.length > 0 || item.alternatives.length > 0) && (
        <details className="mt-2 text-sm"><summary className="w-fit text-primary-text">{t('details')}</summary>
          <div className="mt-3 grid gap-5 sm:grid-cols-2">
            {item.fundingSchedule.length > 0 && <div><p className="mb-1.5 font-medium">{t('schedule')}</p><ol className="grid gap-1">{item.fundingSchedule.map((s) => <li key={s.month} className="flex justify-between gap-4 text-muted"><span>{month(s.month)}</span><span className="money text-foreground">{money(s.amount)}</span></li>)}</ol></div>}
            {item.alternatives.length > 0 && <div><p className="mb-1.5 font-medium">{t('alternatives')}</p><ul className="grid gap-1.5 text-muted">{item.alternatives.map((a) => <li key={a.type}>{t(`alternative.${a.type}`, { budget: a.budget ? money(a.budget) : '', month: a.month ? month(a.month) : '' })}</li>)}</ul></div>}
          </div>
          <p className="sr-only">{number(item.score)}</p>
        </details>)}
      {dialog === 'buy' && <PurchaseDialog item={{ id: item.itemId, name: item.name, price: item.price }} onClose={close} />}
      {dialog === 'adjust' && <Dialog open onOpenChange={close} title={t('adjustTitle', { name: item.name })} description={t('adjustBody')}>
        <Form schema={adjustSchema} defaults={{ month: item.isUserMonth ? item.month : null, monthlyLimit: item.monthlyLimit }} submit={t('saveAdjust')} onSubmit={(body) => decide.mutateAsync(body).then(close)}>
          <SelectField name="month" label={t('buyIn')} placeholder={t('plannerDecides')} options={plan.months.map((m) => ({ value: m.month, label: month(m.month) }))} /><MoneyField name="monthlyLimit" label={t('monthlyLimit')} hint={t('monthlyLimitHint')} />
        </Form></Dialog>}
    </article>
  );
}

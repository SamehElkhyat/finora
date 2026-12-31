'use client';
import type { PurchaseEvaluation } from '@finora/financial-domain';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge, Stat } from '@/components/ui/display';
import { useFormat } from '@/lib/hooks';
import { ACTION_TONE } from './tones';

export function EvaluationView({ evaluation }: { evaluation: PurchaseEvaluation }) {
  const t = useTranslations('evaluation');
  const actions = useTranslations('enums.action');
  const { money, month, message, number, date } = useFormat();
  const { impact } = evaluation;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={ACTION_TONE[evaluation.action]}>{actions(evaluation.action)}</Badge>{evaluation.suggestedDate && <span className="text-sm text-muted">{t('suggested', { date: date(evaluation.suggestedDate) })}</span>}</div>
      <ul className="grid gap-2 text-sm">
        {evaluation.reasons.map((m) => <li key={m.code} className="flex gap-2.5"><CircleCheck className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />{message(m)}</li>)}
        {evaluation.constraints.map((m) => <li key={m.code} className="flex gap-2.5"><CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />{message(m)}</li>)}
      </ul>
      <div className="grid grid-cols-2 gap-4 rounded-xl border bg-surface/40 p-4 sm:grid-cols-3">
        <Stat label={t('priority')} value={`${number(evaluation.priority.score)} / ${number(100)}`} /><Stat label={t('feasibility')} value={`${number(evaluation.feasibility)} / ${number(100)}`} hint={t('feasibilityHint')} /><Stat label={t('remaining')} value={money(evaluation.remaining)} />
        <Stat label={t('safeBefore')} value={money(impact.safeToSpendBefore)} /><Stat label={t('safeAfter')} value={money(impact.safeToSpendAfter)} /><Stat label={t('endAfter')} value={money(impact.projectedEndOfMonthAfter)} tone={Number(impact.projectedEndOfMonthAfter) < 0 ? 'bad' : undefined} />
      </div>
      {evaluation.fundingSchedule.length > 1 && <div><p className="mb-2 text-sm font-medium">{t('schedule')}</p><ol className="divide-y rounded-xl border text-sm">{evaluation.fundingSchedule.map((s) => <li key={s.month} className="flex justify-between px-4 py-2"><span>{month(s.month)}</span><span className="money">{money(s.amount)}</span></li>)}</ol></div>}
    </div>
  );
}

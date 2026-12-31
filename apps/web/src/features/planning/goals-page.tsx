'use client';
import { contributionSchema, savingsGoalSchema, type SavingsGoalDto } from '@finora/contracts';
import { Archive, ArrowDownToLine, ArrowUpFromLine, Ellipsis, History, Pause, Pencil, PiggyBank, Play, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateField, Form, MoneyField, SelectField, TextField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, Loaded, Meter, PageHeader } from '@/components/ui/display';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { usePriorityOptions } from '@/features/records/options';
import { api } from '@/lib/api';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useContributions, useGoals, useWishlist } from '@/lib/queries';
import { GOAL_TONE } from './tones';

type Active = { kind: 'form'; goal: SavingsGoalDto | null } | { kind: 'add' | 'withdraw' | 'history' | 'delete'; goal: SavingsGoalDto } | null;

export function GoalsPage() {
  const t = useTranslations('goals');
  const common = useTranslations('common');
  const query = useGoals();
  const [active, setActive] = useState<Active>(null);
  const close = () => setActive(null);
  const remove = useAction((id: string) => api.delete(`/savings-goals/${id}`), { success: t('deleted'), onSuccess: close });
  const add = <Button onClick={() => setActive({ kind: 'form', goal: null })}><Plus />{t('add')}</Button>;
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}>{add}</PageHeader>
      <Loaded query={query}>{(goals) => {
        const shown = goals.filter((g) => g.status !== 'ARCHIVED');
        return shown.length === 0 ? <div className="card"><EmptyState icon={PiggyBank} title={t('emptyTitle')} body={t('emptyBody')}>{add}</EmptyState></div> : <ul className="grid gap-4 lg:grid-cols-2">{shown.map((goal) => <GoalCard key={goal.id} goal={goal} onAction={setActive} />)}</ul>;
      }}</Loaded>
      {active?.kind === 'form' && <GoalForm goal={active.goal} onClose={close} />}
      {(active?.kind === 'add' || active?.kind === 'withdraw') && <ContributionDialog goal={active.goal} isWithdrawal={active.kind === 'withdraw'} onClose={close} />}
      {active?.kind === 'history' && <HistoryDialog goal={active.goal} onClose={close} />}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteTitle')} body={t('deleteBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (active?.goal) remove.mutate(active.goal.id); }} />
    </>
  );
}
function GoalCard({ goal, onAction }: { goal: SavingsGoalDto; onAction: (active: Active) => void }) {
  const t = useTranslations('goals');
  const common = useTranslations('common');
  const feasibility = useTranslations('enums.feasibility');
  const { money, date, percent, message } = useFormat();
  const setStatus = useAction((status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') => api.patch(`/savings-goals/${goal.id}`, { status }), { success: t('saved') });
  const p = goal.projection;
  const progress = p?.progress ?? Math.min(100, (Number(goal.savedAmount) / Number(goal.targetAmount)) * 100);
  return (
    <li className="card flex flex-col p-5">
      <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h2 className="font-semibold break-words">{goal.name}</h2><div className="mt-1.5 flex flex-wrap gap-1.5"><Badge>{t(`types.${goal.type}`)}</Badge>{goal.status === 'PAUSED' && <Badge tone="warn">{t('paused')}</Badge>}{p && goal.status !== 'PAUSED' && <Badge tone={GOAL_TONE[p.feasibility]}>{feasibility(p.feasibility)}</Badge>}</div></div>
        <Menu trigger={<Button variant="ghost" size="icon" className="-me-2 -mt-1" aria-label={common('actionsFor', { name: goal.name })}><Ellipsis /></Button>}>
          <MenuItem onSelect={() => onAction({ kind: 'form', goal })}><Pencil />{common('edit')}</MenuItem><MenuItem onSelect={() => onAction({ kind: 'history', goal })}><History />{t('history')}</MenuItem>
          {goal.status === 'PAUSED' ? <MenuItem onSelect={() => setStatus.mutate('ACTIVE')}><Play />{t('resume')}</MenuItem> : goal.status === 'ACTIVE' && <MenuItem onSelect={() => setStatus.mutate('PAUSED')}><Pause />{t('pause')}</MenuItem>}
          <MenuItem onSelect={() => setStatus.mutate('ARCHIVED')}><Archive />{t('archive')}</MenuItem><MenuItem danger onSelect={() => onAction({ kind: 'delete', goal })}><Trash2 />{common('delete')}</MenuItem></Menu></div>
      <div className="mt-5 flex items-baseline justify-between gap-3"><p><span className="money text-xl font-semibold">{money(goal.savedAmount)}</span> <span className="text-sm text-muted">{t('ofTarget', { amount: money(goal.targetAmount) })}</span></p><span className="nums text-sm text-muted">{percent(progress / 100)}</span></div>
      <Meter className="mt-2" value={progress} tone={progress >= 100 ? 'good' : 'info'} label={goal.name} />
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted">{t('monthly')}</dt><dd className="money font-medium">{money(goal.monthlyContribution)}</dd></div><div><dt className="text-muted">{t('targetDate')}</dt><dd className="font-medium">{goal.targetDate ? date(goal.targetDate) : t('noDate')}</dd></div></dl>
      {p && <ul className="mt-3 grid gap-1 text-sm text-muted">{p.reasons.map((m) => <li key={m.code}>{message(m)}</li>)}{p.suggestedTargetDate && <li>{t('suggestedDate', { date: date(p.suggestedTargetDate) })}</li>}</ul>}
      <div className="mt-auto flex gap-2 pt-5">{goal.status !== 'COMPLETED' && <Button size="sm" className="flex-1" onClick={() => onAction({ kind: 'add', goal })}><ArrowDownToLine />{t('contribute')}</Button>}<Button size="sm" variant="secondary" className="flex-1" disabled={Number(goal.savedAmount) <= 0} onClick={() => onAction({ kind: 'withdraw', goal })}><ArrowUpFromLine />{t('withdraw')}</Button></div>
    </li>
  );
}
function GoalForm({ goal, onClose }: { goal: SavingsGoalDto | null; onClose: () => void }) {
  const t = useTranslations('goals');
  const priorities = usePriorityOptions();
  const wishlist = useWishlist('all');
  const save = useAction((body: unknown) => (goal ? api.patch(`/savings-goals/${goal.id}`, body) : api.post('/savings-goals', body)), { success: t('saved'), silent: true, onSuccess: onClose });
  if (!wishlist.data) return null;
  const items = wishlist.data.filter((i) => i.status !== 'PURCHASED' && (!i.linkedGoalId || i.linkedGoalId === goal?.id)).map((i) => ({ value: i.id, label: i.name }));
  return (
    <Dialog open onOpenChange={onClose} title={goal ? t('edit') : t('add')}>
      <Form schema={savingsGoalSchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={goal ? { name: goal.name, type: goal.type, targetAmount: goal.targetAmount, targetDate: goal.targetDate, monthlyContribution: goal.monthlyContribution, priority: goal.priority, wishlistItemId: goal.wishlistItem?.id ?? null } : { name: '', type: 'OTHER', targetAmount: '', targetDate: null, monthlyContribution: '0', priority: 3, wishlistItemId: null }}>
        <div className="grid gap-4 sm:grid-cols-2"><TextField name="name" label={t('name')} /><SelectField name="type" label={t('type')} options={(['EMERGENCY_FUND', 'PURCHASE', 'OTHER'] as const).map((value) => ({ value, label: t(`types.${value}`) }))} /><MoneyField name="targetAmount" label={t('target')} /><MoneyField name="monthlyContribution" label={t('monthly')} /><DateField name="targetDate" label={t('targetDate')} hint={t('targetDateHint')} /><SelectField name="priority" label={t('priority')} options={priorities} numeric /></div>
        <SelectField name="wishlistItemId" label={t('linkedItem')} hint={t('linkedItemHint')} placeholder={t('noLink')} options={items} />
      </Form>
    </Dialog>
  );
}
function ContributionDialog({ goal, isWithdrawal, onClose }: { goal: SavingsGoalDto; isWithdrawal: boolean; onClose: () => void }) {
  const t = useTranslations('goals');
  const today = useToday();
  const save = useAction(({ body, key }: { body: { amount: string }; key: string }) => api.post(`/savings-goals/${goal.id}/contributions`, { ...body, amount: isWithdrawal ? `-${body.amount.replace(/^-/, '')}` : body.amount }, key), { success: t('saved'), silent: true, onSuccess: onClose });
  return (
    <Dialog open onOpenChange={onClose} title={isWithdrawal ? t('withdrawTitle', { name: goal.name }) : t('contributeTitle', { name: goal.name })} description={isWithdrawal ? t('withdrawBody') : t('contributeBody')}>
      <Form schema={contributionSchema} submit={isWithdrawal ? t('withdraw') : t('contribute')} defaults={{ amount: '', date: today, notes: null }} onSubmit={(body, key) => save.mutateAsync({ body, key })}><div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('amount')} /><DateField name="date" label={t('date')} /></div><TextField name="notes" label={t('notes')} /></Form>
    </Dialog>
  );
}
function HistoryDialog({ goal, onClose }: { goal: SavingsGoalDto; onClose: () => void }) {
  const t = useTranslations('goals');
  const query = useContributions(goal.id, true);
  const { date, signed } = useFormat();
  return <Dialog open onOpenChange={onClose} title={t('historyTitle', { name: goal.name })}><Loaded query={query}>{(rows) => rows.length === 0 ? <p className="text-sm text-muted">{t('noHistory')}</p> : <ul className="divide-y">{rows.map((r) => <li key={r.id} className="flex justify-between gap-4 py-2.5 text-sm"><span>{date(r.date)}{r.notes && <span className="block text-muted">{r.notes}</span>}</span><span className="money font-medium">{signed(r.amount)}</span></li>)}</ul>}</Loaded></Dialog>;
}

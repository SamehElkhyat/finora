'use client';
import { incomeSourceSchema, receiveIncomeSchema, type IncomeSourceDto } from '@finora/contracts';
import { Banknote, Ellipsis, HandCoins, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { DateField, Form, MoneyField, NumberField, SelectField, SliderField, SwitchField, TextField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Badge, Card, EmptyState, Loaded } from '@/components/ui/display';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useIncome } from '@/lib/queries';
import { useAccountOptions, useFrequencyOptions } from './options';

export function ScheduleFields({ startLabel }: { startLabel: string }) {
  const t = useTranslations('schedule');
  const frequency = useFormContext().watch('frequency') as string;
  const options = useFrequencyOptions();
  return (
    <div className="grid gap-4 sm:grid-cols-2"><SelectField name="frequency" label={t('frequency')} options={options} />{frequency === 'CUSTOM' && <NumberField name="intervalDays" label={t('interval')} min={1} />}<DateField name="startDate" label={startLabel} /><DateField name="endDate" label={t('end')} /></div>
  );
}
function Confidence() {
  const t = useTranslations('income');
  const isConfirmed = useFormContext().watch('isConfirmed') as boolean;
  return <><SwitchField name="isConfirmed" label={t('confirmed')} hint={t('confirmedHint')} />{!isConfirmed && <SliderField name="reliabilityPercent" label={t('reliability')} hint={t('reliabilityHint')} />}</>;
}
function IncomeForm({ source, onClose }: { source: IncomeSourceDto | null; onClose: () => void }) {
  const t = useTranslations('income');
  const today = useToday();
  const save = useAction((body: unknown) => (source ? api.patch(`/income/${source.id}`, body) : api.post('/income', body)), { success: t('saved'), silent: true, onSuccess: onClose });
  return (
    <Dialog open onOpenChange={onClose} title={source ? t('edit') : t('add')}>
      <Form schema={incomeSourceSchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={source ? { name: source.name, amount: source.amount, frequency: source.frequency, intervalDays: source.intervalDays, startDate: source.startDate, endDate: source.endDate, isConfirmed: source.isConfirmed, reliabilityPercent: source.reliabilityPercent, isActive: source.isActive } : { name: '', amount: '', frequency: 'MONTHLY', intervalDays: null, startDate: today, endDate: null, isConfirmed: true, reliabilityPercent: 100, isActive: true }}>
        <div className="grid gap-4 sm:grid-cols-2"><TextField name="name" label={t('name')} /><MoneyField name="amount" label={t('amount')} /></div><ScheduleFields startLabel={t('start')} /><Confidence />{source && <SwitchField name="isActive" label={t('active')} />}
      </Form>
    </Dialog>
  );
}
function ReceiveDialog({ source, onClose }: { source: IncomeSourceDto; onClose: () => void }) {
  const t = useTranslations('income');
  const today = useToday();
  const { date } = useFormat();
  const accounts = useAccountOptions();
  const occurrence = source.nextDate ?? today;
  const save = useAction(({ body, key }: { body: unknown; key: string }) => api.post(`/income/${source.id}/receive`, body, key), { success: t('received'), silent: true, onSuccess: onClose });
  if (!accounts.length) return null;
  return (
    <Dialog open onOpenChange={onClose} title={t('receiveTitle', { name: source.name })} description={t('receiveBody', { date: date(occurrence) })}>
      <Form schema={receiveIncomeSchema} submit={t('receive')} onSubmit={(body, key) => save.mutateAsync({ body, key })} defaults={{ occurrenceDate: occurrence, accountId: (accounts.find((a) => a.isMain && a.isSpendable) ?? accounts[0])?.value ?? '', amount: source.amount, date: today }}>
        <div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('amount')} /><DateField name="date" label={t('receivedOn')} /></div><SelectField name="accountId" label={t('into')} options={accounts} />
      </Form>
    </Dialog>
  );
}
export function IncomeSection() {
  const t = useTranslations('income');
  const common = useTranslations('common');
  const frequencies = useTranslations('enums.frequency');
  const query = useIncome();
  const { money, date, percent } = useFormat();
  const [active, setActive] = useState<{ kind: 'form' | 'receive' | 'delete'; source: IncomeSourceDto | null } | null>(null);
  const close = () => setActive(null);
  const remove = useAction((id: string) => api.delete(`/income/${id}`), { success: t('deleted'), onSuccess: close });
  return (
    <Card title={t('title')} description={t('subtitle')} action={<Button size="sm" variant="secondary" onClick={() => setActive({ kind: 'form', source: null })}><Plus />{t('add')}</Button>}>
      <Loaded query={query}>{(sources) => sources.length === 0 ? <EmptyState icon={Banknote} title={t('emptyTitle')} body={t('emptyBody')} /> : (
        <ul className="divide-y">{sources.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-40 flex-1"><p className="font-medium">{s.name} {!s.isActive && <Badge>{t('paused')}</Badge>} {!s.isConfirmed && <Badge tone="warn">{t('expected', { percent: percent(s.reliabilityPercent / 100) })}</Badge>}</p><p className="text-sm text-muted">{frequencies(s.frequency)}{s.nextDate && s.isActive ? ` · ${t('nextOn', { date: date(s.nextDate) })}` : ''}</p></div>
            <span className="money font-medium">{money(s.amount)}</span>
            {s.isActive && s.nextDate && <Button size="sm" variant="secondary" onClick={() => setActive({ kind: 'receive', source: s })}><HandCoins />{t('receive')}</Button>}
            <Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: s.name })}><Ellipsis /></Button>}><MenuItem onSelect={() => setActive({ kind: 'form', source: s })}><Pencil />{common('edit')}</MenuItem><MenuItem danger onSelect={() => setActive({ kind: 'delete', source: s })}><Trash2 />{common('delete')}</MenuItem></Menu>
          </li>))}</ul>
      )}</Loaded>
      {active?.kind === 'form' && <IncomeForm source={active.source} onClose={close} />}{active?.kind === 'receive' && active.source && <ReceiveDialog source={active.source} onClose={close} />}
      <ConfirmDialog open={active?.kind === 'delete'} onOpenChange={close} title={t('deleteTitle')} body={t('deleteBody')} action={common('delete')} loading={remove.isPending} onConfirm={() => { if (active?.source) remove.mutate(active.source.id); }} />
    </Card>
  );
}

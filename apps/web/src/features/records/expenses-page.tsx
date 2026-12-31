'use client';
import { obligationSchema, recurringExpenseSchema, type ObligationDto, type RecurringExpenseDto } from '@finora/contracts';
import { CalendarClock, Ellipsis, Pencil, Plus, Repeat, RotateCcw, SkipForward, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateField, Form, MoneyField, SelectField, SwitchField, TextField, TextareaField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Badge, Card, EmptyState, Loaded, Meter, PageHeader, Tabs } from '@/components/ui/display';
import { ConfirmDialog, Dialog, Menu, MenuItem } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useCategories, useObligations, useRecurring } from '@/lib/queries';
import { ScheduleFields } from './income-section';
import { useCategoryOptions, usePriorityOptions } from './options';
import { PayDialog } from './pay-dialog';

type Active =
  | { kind: 'rule'; row: RecurringExpenseDto | null } | { kind: 'deleteRule'; row: RecurringExpenseDto }
  | { kind: 'bill'; row: ObligationDto | null } | { kind: 'pay' | 'deleteBill'; row: ObligationDto } | null;

export function ExpensesPage() {
  const t = useTranslations('expenses');
  const common = useTranslations('common');
  const [active, setActive] = useState<Active>(null);
  const close = () => setActive(null);
  const removeRule = useAction((id: string) => api.delete(`/recurring-expenses/${id}`), { success: t('deleted'), onSuccess: close });
  const removeBill = useAction((id: string) => api.delete(`/obligations/${id}`), { success: t('deleted'), onSuccess: close });
  const isDelete = active?.kind === 'deleteRule' || active?.kind === 'deleteBill';
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')}><Button variant="secondary" onClick={() => setActive({ kind: 'bill', row: null })}><CalendarClock />{t('addBill')}</Button><Button onClick={() => setActive({ kind: 'rule', row: null })}><Plus />{t('addRule')}</Button></PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-2"><Bills onAction={setActive} /><Rules onAction={setActive} /></div>
      {active?.kind === 'rule' && <RuleForm rule={active.row} onClose={close} />}{active?.kind === 'bill' && <BillForm bill={active.row} onClose={close} />}{active?.kind === 'pay' && <PayDialog obligation={active.row} onClose={close} />}
      <ConfirmDialog open={isDelete} onOpenChange={close} title={t('deleteTitle')} body={active?.kind === 'deleteRule' ? t('deleteRuleBody') : t('deleteBillBody')} action={common('delete')} loading={removeRule.isPending || removeBill.isPending} onConfirm={() => { if (active?.kind === 'deleteRule') removeRule.mutate(active.row.id); if (active?.kind === 'deleteBill') removeBill.mutate(active.row.id); }} />
    </>
  );
}
function Bills({ onAction }: { onAction: (active: Active) => void }) {
  const t = useTranslations('expenses');
  const common = useTranslations('common');
  const [status, setStatus] = useState<'PENDING' | 'PAID' | 'SKIPPED'>('PENDING');
  const query = useObligations(status);
  const { money, date, category } = useFormat();
  const change = useAction(({ id, action }: { id: string; action: 'skip' | 'reopen' }) => api.post(`/obligations/${id}/${action}`), { success: t('updated') });
  return (
    <Card title={t('bills')} description={t('billsBody')}>
      <div className="mb-3"><Tabs value={status} onChange={setStatus} label={t('bills')} options={(['PENDING', 'PAID', 'SKIPPED'] as const).map((value) => ({ value, label: t(`status.${value}`) }))} /></div>
      <Loaded query={query}>{(bills) => bills.length === 0 ? <EmptyState icon={CalendarClock} title={t('noBills')} body={t('noBillsBody')} /> : (
        <ul className="divide-y">{bills.map((bill) => (
          <li key={bill.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 last:pb-0">
            <div className="min-w-36 flex-1"><p className="font-medium break-words">{bill.name} {bill.isOverdue && <Badge tone="bad">{t('overdue')}</Badge>}</p><p className="text-sm text-muted">{date(bill.dueDate)} · {category(bill.category)}</p>{Number(bill.paidAmount) > 0 && bill.status === 'PENDING' && <p className="text-xs text-muted">{t('partPaid', { amount: money(bill.paidAmount) })}</p>}</div>
            <span className="money font-medium">{money(bill.amount)}</span>{bill.status === 'PENDING' && <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'pay', row: bill })}>{t('pay')}</Button>}
            <Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: bill.name })}><Ellipsis /></Button>}>
              {bill.status === 'PENDING' ? <><MenuItem onSelect={() => onAction({ kind: 'bill', row: bill })}><Pencil />{common('edit')}</MenuItem><MenuItem onSelect={() => change.mutate({ id: bill.id, action: 'skip' })}><SkipForward />{t('skip')}</MenuItem></> : <MenuItem onSelect={() => change.mutate({ id: bill.id, action: 'reopen' })}><RotateCcw />{t('reopen')}</MenuItem>}
              {!bill.recurringExpenseId && <MenuItem danger onSelect={() => onAction({ kind: 'deleteBill', row: bill })}><Trash2 />{common('delete')}</MenuItem>}</Menu>
          </li>))}</ul>
      )}</Loaded>
    </Card>
  );
}
function Rules({ onAction }: { onAction: (active: Active) => void }) {
  const t = useTranslations('expenses');
  const common = useTranslations('common');
  const frequencies = useTranslations('enums.frequency');
  const query = useRecurring();
  const { money, date, category } = useFormat();
  return (
    <Card title={t('rules')} description={t('rulesBody')}>
      <Loaded query={query}>{(rules) => rules.length === 0 ? <EmptyState icon={Repeat} title={t('noRules')} body={t('noRulesBody')} /> : (
        <ul className="divide-y">{rules.map((rule) => (
          <li key={rule.id} className="py-3 first:pt-0 last:pb-0"><div className="flex items-center gap-3">
            <div className="min-w-0 flex-1"><p className="font-medium break-words">{rule.name} {!rule.isEssential && <Badge>{t('optional')}</Badge>} {!rule.isActive && <Badge>{t('paused')}</Badge>}</p><p className="text-sm text-muted">{category(rule.category)} · {frequencies(rule.frequency)}{rule.tracking === 'BILL' && rule.nextDate ? ` · ${t('nextOn', { date: date(rule.nextDate) })}` : ''}</p></div>
            <span className="money font-medium">{money(rule.amount)}</span>
            <Menu trigger={<Button variant="ghost" size="icon" aria-label={common('actionsFor', { name: rule.name })}><Ellipsis /></Button>}><MenuItem onSelect={() => onAction({ kind: 'rule', row: rule })}><Pencil />{common('edit')}</MenuItem><MenuItem danger onSelect={() => onAction({ kind: 'deleteRule', row: rule })}><Trash2 />{common('delete')}</MenuItem></Menu></div>
            {rule.spentThisMonth !== null && rule.frequency === 'MONTHLY' && <div className="mt-2"><Meter value={(Number(rule.spentThisMonth) / Number(rule.amount)) * 100} tone={Number(rule.spentThisMonth) > Number(rule.amount) ? 'bad' : 'info'} label={rule.name} /><p className="mt-1 text-xs text-muted">{t('spentOf', { spent: money(rule.spentThisMonth), amount: money(rule.amount) })}</p></div>}
          </li>))}</ul>
      )}</Loaded>
    </Card>
  );
}
function RuleForm({ rule, onClose }: { rule: RecurringExpenseDto | null; onClose: () => void }) {
  const t = useTranslations('expenses');
  const today = useToday();
  const categories = useCategoryOptions('EXPENSE');
  const priorities = usePriorityOptions();
  const ready = useCategories().isSuccess;
  const save = useAction((body: unknown) => (rule ? api.patch(`/recurring-expenses/${rule.id}`, body) : api.post('/recurring-expenses', body)), { success: t('saved'), silent: true, onSuccess: onClose });
  if (!ready) return null;
  return (
    <Dialog open onOpenChange={onClose} title={rule ? t('editRule') : t('addRule')}>
      <Form schema={recurringExpenseSchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={rule ? { name: rule.name, amount: rule.amount, categoryId: rule.category.id, frequency: rule.frequency, intervalDays: rule.intervalDays, startDate: rule.startDate, endDate: rule.endDate, isEssential: rule.isEssential, priority: rule.priority, tracking: rule.tracking, isActive: rule.isActive, notes: rule.notes } : { name: '', amount: '', categoryId: '', frequency: 'MONTHLY', intervalDays: null, startDate: today, endDate: null, isEssential: true, priority: 3, tracking: 'BILL', isActive: true, notes: null }}>
        <div className="grid gap-4 sm:grid-cols-2"><TextField name="name" label={t('name')} /><MoneyField name="amount" label={t('amount')} /><SelectField name="categoryId" label={t('category')} placeholder={t('choose')} options={categories} /><SelectField name="priority" label={t('priority')} options={priorities} numeric /></div>
        <SelectField name="tracking" label={t('tracking')} hint={t('trackingHint')} options={(['BILL', 'ENVELOPE'] as const).map((value) => ({ value, label: t(`trackings.${value}`) }))} />
        <ScheduleFields startLabel={t('firstDue')} /><SwitchField name="isEssential" label={t('essential')} hint={t('essentialHint')} />{rule && <SwitchField name="isActive" label={t('active')} />}<TextareaField name="notes" label={t('notes')} />
      </Form>
    </Dialog>
  );
}
function BillForm({ bill, onClose }: { bill: ObligationDto | null; onClose: () => void }) {
  const t = useTranslations('expenses');
  const today = useToday();
  const categories = useCategoryOptions('EXPENSE');
  const priorities = usePriorityOptions();
  const ready = useCategories().isSuccess;
  const save = useAction((body: unknown) => (bill ? api.patch(`/obligations/${bill.id}`, body) : api.post('/obligations', body)), { success: t('saved'), silent: true, onSuccess: onClose });
  if (!ready) return null;
  return (
    <Dialog open onOpenChange={onClose} title={bill ? t('editBill') : t('addBill')} description={bill?.recurringExpenseId ? t('oneTimeOnly') : undefined}>
      <Form schema={obligationSchema} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)} defaults={bill ? { name: bill.name, amount: bill.amount, dueDate: bill.dueDate, categoryId: bill.category.id, isEssential: bill.isEssential, priority: bill.priority, notes: bill.notes } : { name: '', amount: '', dueDate: today, categoryId: '', isEssential: true, priority: 3, notes: null }}>
        <div className="grid gap-4 sm:grid-cols-2"><TextField name="name" label={t('name')} /><MoneyField name="amount" label={t('amount')} /><DateField name="dueDate" label={t('dueDate')} /><SelectField name="categoryId" label={t('category')} placeholder={t('choose')} options={categories} /></div>
        <SelectField name="priority" label={t('priority')} options={priorities} numeric /><SwitchField name="isEssential" label={t('essential')} hint={t('essentialHint')} /><TextareaField name="notes" label={t('notes')} />
      </Form>
    </Dialog>
  );
}

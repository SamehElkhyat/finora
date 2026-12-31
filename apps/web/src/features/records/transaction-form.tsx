'use client';
import { createTransactionSchema, refundSchema, updateTransactionSchema, type TransactionDto } from '@finora/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateField, Form, MoneyField, SelectField, TextField, TextareaField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Loaded, Tabs } from '@/components/ui/display';
import { Dialog } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useFormat, useToday } from '@/lib/hooks';
import { useAccounts, useCategories, useMe } from '@/lib/queries';
import { useAccountOptions, useCategoryOptions } from './options';

const TYPES = ['EXPENSE', 'INCOME', 'TRANSFER', 'ADJUSTMENT'] as const;
type Type = (typeof TYPES)[number];
interface DialogProps { open: boolean; onOpenChange: (open: boolean) => void }

export function TransactionDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations('transactions');
  return <Dialog open={open} onOpenChange={onOpenChange} title={t('add')}><TransactionForm onDone={() => onOpenChange(false)} /></Dialog>;
}
export function TransactionForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations('transactions');
  const types = useTranslations('enums.transactionType');
  const [type, setType] = useState<Type>('EXPENSE');
  const accounts = useAccounts();
  const categories = useCategories();
  // The default date must come from the user's time zone, not from this browser's clock.
  const me = useMe();
  return (
    <div className="grid gap-5">
      <Tabs value={type} onChange={setType} label={t('type')} options={TYPES.map((value) => ({ value, label: types(value) }))} />
      <Loaded query={{ ...accounts, data: accounts.data && categories.data && me.data ? accounts.data : undefined, error: accounts.error ?? categories.error ?? me.error }}>{() => <Fields key={type} type={type} onDone={onDone} />}</Loaded>
    </div>
  );
}
function Fields({ type, onDone }: { type: Type; onDone: () => void }) {
  const t = useTranslations('transactions');
  const today = useToday();
  const accounts = useAccountOptions();
  const categories = useCategoryOptions(type === 'INCOME' ? 'INCOME' : 'EXPENSE');
  const save = useAction(({ body, key }: { body: unknown; key: string }) => api.post('/transactions', body, key), { success: t('saved'), silent: true, onSuccess: onDone });
  const accountId = (accounts.find((a) => a.isMain && a.isSpendable) ?? accounts[0])?.value ?? null;
  const base = { accountId: accountId as string, date: today, description: '', notes: null };
  const defaults = type === 'TRANSFER' ? { type, ...base, amount: '', toAccountId: '' } : type === 'ADJUSTMENT' ? { type, ...base, amount: '' } : { type, ...base, amount: '', categoryId: '' };
  if (!accounts.length) return <p className="text-sm text-muted">{t('needAccount')}</p>;
  return (
    <Form schema={createTransactionSchema} defaults={defaults} submit={t('save')} onSubmit={(body, key) => save.mutateAsync({ body, key })}>
      <div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('amount')} {...(type === 'ADJUSTMENT' ? { hint: t('adjustmentHint') } : {})} /><DateField name="date" label={t('date')} /></div>
      {(type === 'EXPENSE' || type === 'INCOME') && <SelectField name="categoryId" label={t('category')} placeholder={t('choose')} options={categories} />}
      <div className="grid gap-4 sm:grid-cols-2"><SelectField name="accountId" label={type === 'TRANSFER' ? t('from') : t('account')} options={accounts} className={type === 'TRANSFER' ? '' : 'sm:col-span-2'} />{type === 'TRANSFER' && <SelectField name="toAccountId" label={t('to')} placeholder={t('choose')} options={accounts} />}</div>
      <TextField name="description" label={t('description')} keepEmpty maxLength={200} /><TextareaField name="notes" label={t('notes')} />
    </Form>
  );
}

export function EditTransactionDialog({ transaction, onClose }: { transaction: TransactionDto; onClose: () => void }) {
  const t = useTranslations('transactions');
  const categories = useCategoryOptions(transaction.type === 'INCOME' ? 'INCOME' : 'EXPENSE');
  const save = useAction((body: unknown) => api.patch(`/transactions/${transaction.id}`, body), { success: t('saved'), silent: true, onSuccess: onClose });
  // Amounts tied to a bill, purchase or refund are corrected by undoing that record, not by editing here.
  const canChangeMoney = transaction.source === 'MANUAL' && (transaction.type === 'EXPENSE' || transaction.type === 'INCOME') && Number(transaction.refundedAmount) === 0;
  const defaults = { date: transaction.date, description: transaction.description, notes: transaction.notes, ...(canChangeMoney ? { amount: transaction.amount, categoryId: transaction.category?.id ?? '' } : {}) };
  return (
    <Dialog open onOpenChange={onClose} title={t('edit')} description={canChangeMoney ? undefined : t('linkedHint')}>
      <Form schema={updateTransactionSchema} defaults={defaults} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)}>
        {canChangeMoney && <div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('amount')} /><SelectField name="categoryId" label={t('category')} options={categories} /></div>}
        <DateField name="date" label={t('date')} /><TextField name="description" label={t('description')} keepEmpty maxLength={200} /><TextareaField name="notes" label={t('notes')} />
      </Form>
    </Dialog>
  );
}
export function RefundDialog({ transaction, onClose }: { transaction: TransactionDto; onClose: () => void }) {
  const t = useTranslations('transactions');
  const today = useToday();
  const { money } = useFormat();
  const accounts = useAccountOptions();
  const save = useAction(({ body, key }: { body: unknown; key: string }) => api.post(`/transactions/${transaction.id}/refund`, body, key), { success: t('refundSaved'), silent: true, onSuccess: onClose });
  return (
    <Dialog open onOpenChange={onClose} title={t('refund')} description={t('refundBody', { amount: money(transaction.amount), refunded: money(transaction.refundedAmount) })}>
      <Form schema={refundSchema} defaults={{ amount: '', date: today, accountId: transaction.account.id, notes: null }} submit={t('refund')} onSubmit={(body, key) => save.mutateAsync({ body, key })} footer={<Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>}>
        <MoneyField name="amount" label={t('refundAmount')} /><DateField name="date" label={t('date')} /><SelectField name="accountId" label={t('to')} options={accounts} />
      </Form>
    </Dialog>
  );
}

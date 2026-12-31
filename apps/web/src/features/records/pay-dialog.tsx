'use client';
import { payObligationSchema, type ObligationDto } from '@finora/contracts';
import { money, toAmount } from '@finora/financial-domain';
import { useTranslations } from 'next-intl';
import { DateField, Form, MoneyField, SelectField, SwitchField } from '@/components/form/form';
import { Dialog } from '@/components/ui/overlay';
import { api } from '@/lib/api';
import { useAction, useToday } from '@/lib/hooks';
import { useAccountOptions } from './options';

export function PayDialog({ obligation, onClose }: { obligation: ObligationDto; onClose: () => void }) {
  const t = useTranslations('expenses');
  const today = useToday();
  const accounts = useAccountOptions();
  const pay = useAction(({ body, key }: { body: unknown; key: string }) => api.post(`/obligations/${obligation.id}/pay`, body, key), { success: t('paid'), silent: true, onSuccess: onClose });
  if (!accounts.length) return null;
  return (
    <Dialog open onOpenChange={onClose} title={t('payTitle', { name: obligation.name })}>
      <Form schema={payObligationSchema} submit={t('recordPayment')} onSubmit={(body, key) => pay.mutateAsync({ body, key })} defaults={{ accountId: (accounts.find((a) => a.isMain && a.isSpendable) ?? accounts[0])?.value ?? '', amount: toAmount(money(obligation.amount).minus(obligation.paidAmount)), date: today, settles: true }}>
        <div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('amount')} /><DateField name="date" label={t('paidOn')} /></div><SelectField name="accountId" label={t('payFrom')} options={accounts} /><SwitchField name="settles" label={t('settles')} hint={t('settlesHint')} />
      </Form>
    </Dialog>
  );
}

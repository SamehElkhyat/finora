'use client';
import { purchaseItemSchema } from '@finora/contracts';
import { useTranslations } from 'next-intl';
import { DateField, Form, MoneyField, SelectField } from '@/components/form/form';
import { Dialog } from '@/components/ui/overlay';
import { useAccountOptions, useCategoryOptions } from '@/features/records/options';
import { api } from '@/lib/api';
import { useAction, useToday } from '@/lib/hooks';

export function PurchaseDialog({ item, onClose }: { item: { id: string; name: string; price: string; categoryId?: string | null }; onClose: () => void }) {
  const t = useTranslations('wishlist');
  const today = useToday();
  const accounts = useAccountOptions();
  const categories = useCategoryOptions('EXPENSE');
  const buy = useAction(({ body, key }: { body: unknown; key: string }) => api.post(`/wishlist/${item.id}/purchase`, body, key), { success: t('purchased'), silent: true, onSuccess: onClose });
  if (!accounts.length || !categories.length) return null;
  return (
    <Dialog open onOpenChange={onClose} title={t('buyTitle', { name: item.name })} description={t('buyBody')}>
      <Form schema={purchaseItemSchema} submit={t('recordPurchase')} onSubmit={(body, key) => buy.mutateAsync({ body, key })} defaults={{ accountId: (accounts.find((a) => a.isMain && a.isSpendable) ?? accounts[0])?.value ?? '', amount: item.price, date: today, categoryId: item.categoryId ?? '' }}>
        <div className="grid gap-4 sm:grid-cols-2"><MoneyField name="amount" label={t('paidAmount')} /><DateField name="date" label={t('boughtOn')} /><SelectField name="accountId" label={t('paidFrom')} options={accounts} /><SelectField name="categoryId" label={t('category')} placeholder={t('choose')} options={categories} /></div>
      </Form>
    </Dialog>
  );
}

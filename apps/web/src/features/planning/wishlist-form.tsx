'use client';
import { CLASSIFICATIONS, wishlistItemSchema, type WishlistItemDto } from '@finora/contracts';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateField, Form, MoneyField, NumberField, SelectField, SliderField, TextField, TextareaField } from '@/components/form/form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/overlay';
import { useCategoryOptions } from '@/features/records/options';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction } from '@/lib/hooks';
import { useCategories } from '@/lib/queries';

export function WishlistDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (open: boolean) => void; item?: WishlistItemDto }) {
  const t = useTranslations('wishlist');
  return <Dialog open={open} onOpenChange={onOpenChange} title={item ? t('edit') : t('add')} description={item ? undefined : t('addBody')}><WishlistForm item={item ?? null} onDone={() => onOpenChange(false)} /></Dialog>;
}
function WishlistForm({ item, onDone }: { item: WishlistItemDto | null; onDone: () => void }) {
  const t = useTranslations('wishlist');
  const classes = useTranslations('enums.classification');
  const categories = useCategoryOptions('EXPENSE');
  const ready = useCategories().isSuccess;
  const [more, setMore] = useState(false);
  const save = useAction((body: unknown) => (item ? api.patch(`/wishlist/${item.id}`, body) : api.post('/wishlist', body)), { success: t('saved'), silent: true, onSuccess: onDone });
  if (!ready) return null;
  const defaults = item
    ? { name: item.name, description: item.description, price: item.price, categoryId: item.category?.id ?? null, classification: item.classification, necessity: item.necessity, urgency: item.urgency, personalImportance: item.personalImportance, postponementImpact: item.postponementImpact, priorityOverride: item.priorityOverride, neededBy: item.neededBy, monthlyPriceChangePercent: item.monthlyPriceChangePercent, productUrl: item.productUrl, imageUrl: item.imageUrl, notes: item.notes }
    : { name: '', description: null, price: '', categoryId: null, classification: 'IMPORTANT' as const, necessity: 50, urgency: 50, personalImportance: 50, postponementImpact: 30, priorityOverride: null, neededBy: null, monthlyPriceChangePercent: 0, productUrl: null, imageUrl: null, notes: null };
  return (
    <Form schema={wishlistItemSchema} defaults={defaults} submit={t('save')} onSubmit={(body) => save.mutateAsync(body)}>
      <div className="grid gap-4 sm:grid-cols-2"><TextField name="name" label={t('name')} /><MoneyField name="price" label={t('price')} /><SelectField name="classification" label={t('classification')} options={CLASSIFICATIONS.map((value) => ({ value, label: classes(value) }))} /><SelectField name="categoryId" label={t('category')} placeholder={t('noCategory')} options={categories} /></div>
      <DateField name="neededBy" label={t('neededBy')} hint={t('neededByHint')} />
      <fieldset className="grid gap-4 rounded-xl border p-4"><legend className="px-1 text-sm font-medium">{t('priorityFactors')}</legend><SliderField name="necessity" label={t('necessity')} /><SliderField name="urgency" label={t('urgency')} /><SliderField name="personalImportance" label={t('personalImportance')} /><SliderField name="postponementImpact" label={t('postponementImpact')} /></fieldset>
      <Button variant="ghost" size="sm" className="justify-self-start" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown className={cn('transition-transform', more && 'rotate-180')} />{t('moreOptions')}</Button>
      <div className={cn('grid gap-4', !more && 'hidden')}>
        <div className="grid gap-4 sm:grid-cols-2"><NumberField name="priorityOverride" label={t('override')} hint={t('overrideHint')} min={0} max={100} /><NumberField name="monthlyPriceChangePercent" label={t('priceChange')} hint={t('priceChangeHint')} min={-50} max={50} step={0.5} /></div>
        <TextField name="productUrl" type="url" label={t('productUrl')} placeholder="https://" dir="ltr" /><TextField name="imageUrl" type="url" label={t('imageUrl')} placeholder="https://" dir="ltr" /><TextField name="description" label={t('description')} /><TextareaField name="notes" label={t('notes')} />
      </div>
    </Form>
  );
}

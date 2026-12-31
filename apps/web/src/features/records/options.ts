'use client';
import { FREQUENCIES } from '@finora/contracts';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/hooks';
import { useAccounts, useCategories } from '@/lib/queries';

export function useCategoryOptions(kind: 'INCOME' | 'EXPENSE', filter: 'all' | 'essential' = 'all') {
  const { data = [] } = useCategories();
  const { category } = useFormat();
  return data.filter((c) => c.kind === kind && (filter === 'all' || c.isEssential)).map((c) => ({ value: c.id, label: category(c) }));
}
/** Records are kept in the user's main currency, so accounts in other currencies are named with theirs. */
export function useAccountOptions() {
  const { data = [] } = useAccounts();
  const { currency, money } = useFormat();
  return data.filter((a) => !a.isArchived).map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balance, { currency: a.currency })}`, isMain: a.currency === currency, isSpendable: a.isSpendable }));
}
export function useFrequencyOptions() {
  const t = useTranslations('enums.frequency');
  return FREQUENCIES.map((f) => ({ value: f, label: t(f) }));
}
export function usePriorityOptions() {
  const t = useTranslations('enums.priority');
  return (['1', '2', '3', '4', '5'] as const).map((p) => ({ value: p, label: t(p) }));
}

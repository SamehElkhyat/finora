'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations, type Messages } from 'next-intl';
import { useMemo } from 'react';
import { toast } from 'sonner';
import type { CategoryDto } from '@finora/contracts';
import { formatDate, formatMoney, formatMonth, formatNumber, renderMessage, type Message } from '@finora/financial-domain';
import { ApiRequestError } from './api';
import { useMe } from './queries';

type CategoryKey = keyof Messages['categories'];
export const useAppLocale = () => useLocale();

/** All display formatting for the signed-in user's language and currency. */
export function useFormat() {
  const locale = useAppLocale();
  const { data } = useMe();
  const currency = data?.currency ?? 'EGP';
  const t = useTranslations('categories');
  return useMemo(() => ({
    currency, locale,
    money: (amount: string | number, options?: { compact?: boolean; currency?: string }) => formatMoney(amount, options?.currency ?? currency, locale, options),
    signed: (amount: string) => `${Number(amount) > 0 ? '+' : ''}${formatMoney(amount, currency, locale)}`,
    date: (date: string) => formatDate(date.slice(0, 10), locale),
    month: (month: string, style?: 'long' | 'short') => formatMonth(month, locale, style),
    number: (value: number) => formatNumber(value, locale),
    percent: (value: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { style: 'percent', maximumFractionDigits: 0 }).format(value),
    message: (message: Message) => renderMessage(message, locale, currency),
    category: (category: Pick<CategoryDto, 'key' | 'name'>) => {
      const key = category.key as CategoryKey | null;
      return key && t.has(key) ? t(key) : category.name;
    },
  }), [currency, locale, t]);
}
export const useToday = () => useMe().data?.today ?? new Date().toISOString().slice(0, 10);

export function useErrorText() {
  const t = useTranslations('errors');
  return (error: unknown) => (error instanceof ApiRequestError && t.has(error.code) ? t(error.code) : t('INTERNAL'));
}

/**
 * Runs a change, reports the outcome and refreshes. Almost every record feeds the same engine, so one
 * change can move any figure on screen; refetching what is mounted is simpler and never misses one.
 */
export function useAction<Input = void, Output = unknown>(run: (input: Input) => Promise<Output>, options: { success?: string; onSuccess?: (output: Output, input: Input) => void; silent?: boolean } = {}) {
  const client = useQueryClient();
  const describe = useErrorText();
  return useMutation({
    mutationFn: run,
    onSuccess: async (output, input) => {
      if (options.success) toast.success(options.success);
      options.onSuccess?.(output, input);
      await client.invalidateQueries();
    },
    onError: (error) => { if (!options.silent) toast.error(describe(error)); },
  });
}

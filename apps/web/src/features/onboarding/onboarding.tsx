'use client';
import { CURRENCIES, onboardingSchema, type OnboardingInput } from '@finora/contracts';
import { addDays, addMonths, formatNumber, monthOf } from '@finora/financial-domain';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';
import { DateField, MoneyField, SelectField, SliderField, TextField } from '@/components/form/form';
import { LocaleToggle } from '@/components/locale-toggle';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Loaded } from '@/components/ui/display';
import { api, ApiRequestError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAction, useAppLocale } from '@/lib/hooks';
import { useMe } from '@/lib/queries';

const PRESETS = [
  { categoryKey: 'rent', tracking: 'BILL' }, { categoryKey: 'food', tracking: 'ENVELOPE' }, { categoryKey: 'transport', tracking: 'ENVELOPE' }, { categoryKey: 'electricity', tracking: 'BILL' },
  { categoryKey: 'water', tracking: 'BILL' }, { categoryKey: 'internet', tracking: 'BILL' }, { categoryKey: 'mobile', tracking: 'BILL' }, { categoryKey: 'medical', tracking: 'ENVELOPE' }, { categoryKey: 'family', tracking: 'BILL' }, { categoryKey: 'education', tracking: 'BILL' },
] as const;
type Maybe = string | null;
export interface OnboardingValues {
  currency: string; incomeStability: string; salary: { amount: Maybe; nextDate: string }; additionalIncome: { amount: Maybe; nextDate: string };
  cashBalance: Maybe; bankBalance: Maybe; savingsBalance: Maybe;
  expenses: { name: string; amount: Maybe; categoryKey: string; tracking: string; nextDate: string }[];
  debt: { name: Maybe; monthlyPayment: Maybe; nextDate: string; endDate: Maybe }; goal: { name: Maybe; targetAmount: Maybe; monthlyContribution: Maybe };
  reserveMode: string; reserveValue: Maybe; allocationPercent: number;
}
/** Sections without an amount were skipped, so they are left out instead of failing validation. */
export function toRequest(values: OnboardingValues) {
  const { debt, ...rest } = values;
  return {
    ...rest, salary: values.salary.amount ? values.salary : null, additionalIncome: values.additionalIncome.amount ? values.additionalIncome : null,
    cashBalance: values.cashBalance ?? '0', bankBalance: values.bankBalance ?? '0', savingsBalance: values.savingsBalance ?? '0', reserveValue: values.reserveValue ?? '0',
    expenses: values.expenses.filter((e) => e.amount), debts: debt.monthlyPayment ? [debt] : [],
    goal: values.goal.targetAmount ? { ...values.goal, monthlyContribution: values.goal.monthlyContribution ?? '0' } : null,
  };
}
const resolver: Resolver<OnboardingValues> = (values) => {
  const result = onboardingSchema.safeParse(toRequest(values));
  if (result.success) return { values, errors: {} };
  const kept = values.expenses.flatMap((e, index) => (e.amount ? [index] : []));
  const errors: Record<string, unknown> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.map(String);
    if (path[0] === 'expenses') path[1] = String(kept[Number(path[1])]);
    if (path[0] === 'debts') path.splice(0, 2, 'debt');
    let node = errors;
    path.slice(0, -1).forEach((key) => { node = (node[key] ??= {}) as Record<string, unknown>; });
    node[path.at(-1) ?? 'root'] = { type: 'validation', message: issue.message };
  }
  return { values: {}, errors: errors as FieldErrors<OnboardingValues> };
};
const STEPS = [
  { key: 'basics', fields: ['currency', 'incomeStability'] }, { key: 'income', fields: ['salary', 'additionalIncome'] }, { key: 'balances', fields: ['cashBalance', 'bankBalance', 'savingsBalance'] },
  { key: 'expenses', fields: ['expenses'] }, { key: 'commitments', fields: ['debt', 'goal'] }, { key: 'safety', fields: ['reserveMode', 'reserveValue', 'allocationPercent'] },
] as const;

export function Onboarding() {
  const me = useMe();
  const router = useRouter();
  const onboarded = me.data?.onboarded;
  useEffect(() => { if (onboarded) router.replace('/dashboard'); }, [onboarded, router]);
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4"><Logo /><LocaleToggle /></header>
      <main className="mx-auto max-w-3xl px-4 pb-16"><Loaded query={me}>{(user) => <Wizard today={user.today} />}</Loaded></main>
    </div>
  );
}
function Wizard({ today }: { today: string }) {
  const t = useTranslations('onboarding');
  const common = useTranslations('common');
  const categories = useTranslations('categories');
  const locale = useAppLocale();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextMonth = `${addMonths(monthOf(today), 1)}-01`;
  const form = useForm<OnboardingValues>({
    resolver,
    defaultValues: {
      currency: 'EGP', incomeStability: 'STABLE', salary: { amount: null, nextDate: nextMonth }, additionalIncome: { amount: null, nextDate: nextMonth }, cashBalance: null, bankBalance: null, savingsBalance: null,
      expenses: PRESETS.map((p) => ({ ...p, name: categories(p.categoryKey), amount: null, nextDate: p.tracking === 'ENVELOPE' ? today : addDays(nextMonth, 4) })),
      debt: { name: null, monthlyPayment: null, nextDate: nextMonth, endDate: null }, goal: { name: null, targetAmount: null, monthlyContribution: null }, reserveMode: 'FIXED', reserveValue: null, allocationPercent: 80,
    },
  });
  const finish = useAction((body: Partial<OnboardingInput> | ReturnType<typeof toRequest>) => api.post('/financial-profile/onboarding', body), { onSuccess: () => router.replace('/dashboard') });
  const current = STEPS[step] ?? STEPS[0];
  const isLast = step === STEPS.length - 1;
  const [currency, reserveMode] = useWatch({ control: form.control, name: ['currency', 'reserveMode'] });
  const move = (to: number) => { setStep(to); heading.current?.focus(); };
  const next = async () => {
    if (!(await form.trigger([...current.fields]))) return;
    if (isLast) finish.mutate(toRequest(form.getValues())); else move(step + 1);
  };
  const failed = finish.error instanceof ApiRequestError && Object.keys(finish.error.fields).length > 0;
  return (
    <FormProvider {...form}>
      <ol aria-label={t('progress')} className="mt-4 mb-8 flex gap-1.5">{STEPS.map((s, i) => <li key={s.key} aria-current={i === step ? 'step' : undefined} className={cn('h-1.5 flex-1 rounded-full transition-colors', i <= step ? 'bg-primary' : 'bg-raised')}><span className="sr-only">{t(`steps.${s.key}.title`)}</span></li>)}</ol>
      <form noValidate onSubmit={(event) => { event.preventDefault(); void next(); }} className="card p-6 sm:p-8">
        <p className="text-sm text-muted">{t('stepOf', { step: formatNumber(step + 1, locale), total: formatNumber(STEPS.length, locale) })}</p>
        <h1 ref={heading} tabIndex={-1} className="mt-1 text-xl font-semibold outline-none">{t(`steps.${current.key}.title`)}</h1><p className="mt-1 max-w-xl text-muted">{t(`steps.${current.key}.body`)}</p>
        <div key={current.key} className="anim-page mt-6 grid gap-5" data-currency={currency}>
          {current.key === 'basics' && <div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="currency" label={t('currency')} hint={t('currencyHint')} options={CURRENCIES.map((c) => ({ value: c, label: `${c} · ${new Intl.DisplayNames([locale], { type: 'currency' }).of(c)}` }))} />
            <SelectField name="incomeStability" label={t('stability')} options={(['STABLE', 'VARIABLE', 'IRREGULAR'] as const).map((v) => ({ value: v, label: t(`stabilities.${v}`) }))} />
          </div>}
          {current.key === 'income' && <div className="grid gap-4 sm:grid-cols-2">
            <MoneyField name="salary.amount" label={t('salary')} currency={currency} /><DateField name="salary.nextDate" label={t('nextPay')} /><MoneyField name="additionalIncome.amount" label={t('additional')} currency={currency} /><DateField name="additionalIncome.nextDate" label={t('nextPay')} />
          </div>}
          {current.key === 'balances' && <div className="grid gap-4 sm:grid-cols-3"><MoneyField name="cashBalance" label={t('cash')} currency={currency} /><MoneyField name="bankBalance" label={t('bank')} currency={currency} /><MoneyField name="savingsBalance" label={t('savings')} hint={t('savingsHint')} currency={currency} /></div>}
          {current.key === 'expenses' && <div className="grid gap-4 sm:grid-cols-2">{PRESETS.map((p, i) => (
            <fieldset key={p.categoryKey} className="grid grid-cols-[1.2fr_1fr] gap-2"><MoneyField name={`expenses.${i}.amount`} label={categories(p.categoryKey)} currency={currency} />{p.tracking === 'BILL' ? <DateField name={`expenses.${i}.nextDate`} label={t('nextDue')} /> : <p className="self-end pb-2.5 text-xs text-muted">{t('envelope')}</p>}</fieldset>))}</div>}
          {current.key === 'commitments' && <>
            <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-medium">{t('debt')}</legend><TextField name="debt.name" label={t('debtName')} /><MoneyField name="debt.monthlyPayment" label={t('monthlyPayment')} currency={currency} /><DateField name="debt.nextDate" label={t('nextDue')} /><DateField name="debt.endDate" label={t('lastPayment')} /></fieldset>
            <fieldset className="grid gap-4 border-t pt-5 sm:grid-cols-3"><legend className="sr-only">{t('goal')}</legend><TextField name="goal.name" label={t('goalName')} /><MoneyField name="goal.targetAmount" label={t('goalTarget')} currency={currency} /><MoneyField name="goal.monthlyContribution" label={t('goalMonthly')} currency={currency} /></fieldset></>}
          {current.key === 'safety' && <><div className="grid gap-4 sm:grid-cols-2">
            <SelectField name="reserveMode" label={t('reserveMode')} options={(['FIXED', 'MONTHS_OF_ESSENTIALS'] as const).map((v) => ({ value: v, label: t(`reserveModes.${v}`) }))} />
            {reserveMode === 'FIXED' ? <MoneyField name="reserveValue" label={t('reserveAmount')} currency={currency} /> : <TextField name="reserveValue" label={t('reserveMonths')} inputMode="decimal" />}</div>
            <SliderField name="allocationPercent" label={t('allocation')} hint={t('allocationHint')} /></>}
          {failed && <p role="alert" className="text-sm text-danger">{t('checkSteps')}</p>}
        </div>
        <div className="mt-8 flex items-center gap-2">
          {step > 0 && <Button variant="ghost" onClick={() => move(step - 1)}><ArrowLeft className="rtl:rotate-180" />{common('back')}</Button>}
          <Button type="submit" className="ms-auto" loading={finish.isPending}>{isLast ? t('finish') : common('next')}{isLast ? <Check /> : <ArrowRight className="rtl:rotate-180" />}</Button>
        </div>
      </form>
      <p className="mt-5 text-center text-sm text-muted">{t('skipHint')} <button type="button" className="font-medium text-primary-text underline-offset-4 hover:underline" disabled={finish.isPending} onClick={() => finish.mutate({ currency: currency as OnboardingInput['currency'] })}>{t('skip')}</button></p>
    </FormProvider>
  );
}

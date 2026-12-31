import { onboardingSchema } from '@finora/contracts';
import { describe, expect, it } from 'vitest';
import { normaliseAmount } from '@/components/form/form';
import { toRequest, type OnboardingValues } from '@/features/onboarding/onboarding';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';

const flatten = (node: object, path = ''): Record<string, string> => Object.assign({}, ...Object.entries(node).map(([key, value]) => (typeof value === 'string' ? { [path + key]: value } : flatten(value as object, `${path}${key}.`)))) as Record<string, string>;
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();

describe('translations', () => {
  const [english, arabic] = [flatten(en), flatten(ar)];
  it('has the same keys in both languages', () => expect(Object.keys(arabic).sort()).toEqual(Object.keys(english).sort()));
  it('uses the same placeholders in both languages', () => {
    for (const [key, text] of Object.entries(english)) expect(placeholders(arabic[key] ?? ''), key).toEqual(placeholders(text));
  });
});

describe('amount input', () => {
  it.each([['1,500.50', '1500.50'], ['٢٥٠', '250'], ['١٬٢٠٠٫٧٥', '1200.75'], ['  40 ', '40'], ['', null], ['-300', '-300'], ['abc', 'abc']])('reads %j as %j', (typed, expected) => expect(normaliseAmount(typed)).toBe(expected));
});

describe('onboarding request', () => {
  const blank: OnboardingValues = {
    currency: 'EGP', incomeStability: 'STABLE', salary: { amount: null, nextDate: '2026-04-01' }, additionalIncome: { amount: null, nextDate: '2026-04-01' }, cashBalance: null, bankBalance: null, savingsBalance: null,
    expenses: [{ name: 'Rent', amount: null, categoryKey: 'rent', tracking: 'BILL', nextDate: '2026-04-05' }, { name: 'Food', amount: '3000', categoryKey: 'food', tracking: 'ENVELOPE', nextDate: '2026-03-10' }],
    debt: { name: null, monthlyPayment: null, nextDate: '2026-04-01', endDate: null }, goal: { name: null, targetAmount: null, monthlyContribution: null }, reserveMode: 'FIXED', reserveValue: null, allocationPercent: 80,
  };
  it('leaves out skipped sections and still satisfies the API schema', () => {
    const request = onboardingSchema.parse(toRequest(blank));
    expect(request).toMatchObject({ salary: null, goal: null, debts: [], bankBalance: '0' });
    expect(request.expenses.map((e) => e.name)).toEqual(['Food']);
  });
  it('asks for a name when a debt has an amount', () => expect(onboardingSchema.safeParse(toRequest({ ...blank, debt: { ...blank.debt, monthlyPayment: '500' } })).success).toBe(false));
});

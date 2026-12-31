import type { EngineBill, EngineGoal, EngineIncomeSource, EngineInput, EngineRule, EngineWishlistItem } from '../src/index.js';

/** The scenario from the product brief: 15,000 salary, 9,000 essentials, 1,000 debt. Today is payday. */
export function makeInput(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    today: '2026-03-01', currency: 'EGP',
    accounts: [{ id: 'bank', balance: '15000', isSpendable: true }],
    incomeSources: [income()],
    receivedIncomeThisMonth: '15000',
    bills: [],
    rules: [
      rule({ id: 'food', amount: '3000', tracking: 'ENVELOPE', categoryId: 'food' }),
      rule({ id: 'transport', amount: '1200', tracking: 'ENVELOPE', categoryId: 'transport' }),
      rule({ id: 'internet', amount: '800', startDate: '2026-01-10' }),
      rule({ id: 'other', amount: '4000', startDate: '2026-01-05' }),
      rule({ id: 'loan', amount: '1000', startDate: '2026-01-15', isDebt: true }),
    ],
    envelopeSpending: {}, goals: [], committedPurchases: [],
    settings: { reserveMode: 'FIXED', reserveValue: '0', allocationPercent: 100 },
    ...overrides,
  };
}
export const income = (o: Partial<EngineIncomeSource> = {}): EngineIncomeSource => ({
  id: 'salary', name: 'Salary', amount: '15000', frequency: 'MONTHLY', startDate: '2026-01-01', isConfirmed: true,
  reliabilityPercent: 100, receivedDates: ['2026-03-01'], ...o,
});
export const rule = (o: Partial<EngineRule> = {}): EngineRule => ({
  id: 'rule', name: o.id ?? 'Rule', amount: '100', frequency: 'MONTHLY', startDate: '2026-01-01', categoryId: 'misc',
  isEssential: true, isDebt: false, tracking: 'BILL', ...o,
});
export const bill = (o: Partial<EngineBill> = {}): EngineBill => ({
  id: 'bill', ruleId: null, name: 'Bill', amount: '100', paidAmount: '0', dueDate: '2026-03-10', status: 'PENDING', isEssential: true, isDebt: false, ...o,
});
export const goal = (o: Partial<EngineGoal> = {}): EngineGoal => ({
  id: 'goal', name: 'Goal', type: 'OTHER', targetAmount: '6000', savedAmount: '0', targetDate: null, monthlyContribution: '1000',
  contributedThisMonth: '0', priority: 1, ...o,
});
export const item = (o: Partial<EngineWishlistItem> = {}): EngineWishlistItem => ({
  id: 'item', name: 'Item', price: '2000', classification: 'IMPORTANT', necessity: 50, urgency: 50, personalImportance: 50,
  postponementImpact: 50, priorityOverride: null, neededBy: null, monthlyPriceChangePercent: 0, linkedGoalId: null, ...o,
});

import { addDays, monthOf } from './dates.js';
import { money, ratio, sumMoney, ZERO } from './money.js';
import { monthlyEquivalent, obligationsBetween, totalOf, typicalMonthlyCost } from './obligations.js';
import type { FinancialPosition } from './position.js';
import type { EngineInput, Message } from './types.js';

export type IndicatorStatus = 'GOOD' | 'WATCH' | 'RISK' | 'UNKNOWN';
export type IndicatorKey =
  | 'essentialRatio' | 'savingsRate' | 'discretionaryRatio' | 'debtToIncome'
  | 'reserveCoverage' | 'budgetUtilization' | 'endOfMonthBalance' | 'obligationPressure';
export interface HealthIndicator {
  key: IndicatorKey;
  /** Ratio (0.35 = 35%), number of months, or an amount, depending on the key. */
  value: number | null;
  unit: 'PERCENT' | 'MONTHS' | 'MONEY';
  status: IndicatorStatus;
  explanation: Message;
}
export interface MonthActuals { income: string; essentialExpenses: string; discretionaryExpenses: string; budgeted: string; budgetSpent: string }

const PRESSURE_DAYS = 14;
/** Rules of thumb for colouring indicators. They are guidance, not credit criteria. */
const THRESHOLDS: Record<Exclude<IndicatorKey, 'endOfMonthBalance'>, { good: number; watch: number; higherIsBetter?: true }> = {
  essentialRatio: { good: 0.6, watch: 0.8 },
  savingsRate: { good: 0.1, watch: 0.03, higherIsBetter: true },
  discretionaryRatio: { good: 0.3, watch: 0.45 },
  debtToIncome: { good: 0.2, watch: 0.36 },
  reserveCoverage: { good: 3, watch: 1, higherIsBetter: true },
  budgetUtilization: { good: 0.85, watch: 1 },
  obligationPressure: { good: 0.5, watch: 0.9 },
};

function rate(key: keyof typeof THRESHOLDS, value: number | null): IndicatorStatus {
  if (value === null) return 'UNKNOWN';
  const { good, watch, higherIsBetter } = THRESHOLDS[key];
  if (higherIsBetter) return value >= good ? 'GOOD' : value >= watch ? 'WATCH' : 'RISK';
  return value <= good ? 'GOOD' : value <= watch ? 'WATCH' : 'RISK';
}

export function calculateHealth(input: EngineInput, position: FinancialPosition, actuals: MonthActuals): HealthIndicator[] {
  const month = monthOf(input.today);
  const typicalIncome = sumMoney(input.incomeSources.map((s) => monthlyEquivalent(s.amount, s, month).times(s.reliabilityPercent).div(100)));
  // Someone with irregular income may have no sources; what actually arrived is then the best measure.
  const income = typicalIncome.gt(0) ? typicalIncome : money(actuals.income);
  const essentials = typicalMonthlyCost(input, (rule) => rule.isEssential);
  const debt = typicalMonthlyCost(input, (rule) => rule.isDebt)
    .plus(sumMoney(input.bills.filter((b) => b.isDebt && !b.ruleId && monthOf(b.dueDate) === month).map((b) => b.amount)));
  const saving = sumMoney(input.goals.map((g) => g.monthlyContribution));
  const reserve = money(position.heldSavings);
  const pressure = totalOf(obligationsBetween(input, input.today, addDays(input.today, PRESSURE_DAYS)));
  const spendable = money(position.spendableBalance);

  const indicator = (key: keyof typeof THRESHOLDS, value: number | null, unit: 'PERCENT' | 'MONTHS' = 'PERCENT'): HealthIndicator => ({
    key, value, unit, status: rate(key, value),
    explanation: { code: value === null ? `health.${key}.unknown` : `health.${key}`, params: value === null ? {} : { value: unit === 'PERCENT' ? Math.round(value * 100) : Number(value.toFixed(1)), days: PRESSURE_DAYS } },
  });
  const endOfMonth = money(position.projectedEndOfMonth);
  return [
    indicator('essentialRatio', ratio(essentials, income)),
    indicator('savingsRate', ratio(saving, income)),
    indicator('discretionaryRatio', ratio(money(actuals.discretionaryExpenses), income)),
    indicator('debtToIncome', ratio(debt, income)),
    indicator('reserveCoverage', ratio(reserve, essentials), 'MONTHS'),
    indicator('budgetUtilization', ratio(money(actuals.budgetSpent), money(actuals.budgeted))),
    {
      key: 'endOfMonthBalance', value: endOfMonth.toNumber(), unit: 'MONEY',
      status: endOfMonth.lt(ZERO) ? 'RISK' : endOfMonth.lt(essentials.times(0.25)) ? 'WATCH' : 'GOOD',
      explanation: { code: endOfMonth.lt(0) ? 'health.endOfMonthBalance.negative' : 'health.endOfMonthBalance', params: { amount: position.projectedEndOfMonth } },
    },
    indicator('obligationPressure', pressure.isZero() ? 0 : spendable.gt(0) ? ratio(pressure, spendable) : null),
  ];
}

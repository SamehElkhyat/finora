import { addDays, endOfMonth, startOfMonth, type MonthKey } from './dates.js';
import { atLeastZero, minMoney, money, sumMoney, toAmount, ZERO, type Money } from './money.js';
import { nextMainIncomeDate, obligationsBetween, totalOf } from './obligations.js';
import { nextMonths, remainingContribution, safety, upcomingIncome } from './position.js';
import type { EngineInput } from './types.js';

export const DEFAULT_HORIZON_MONTHS = 12;

export interface MonthForecast {
  month: MonthKey;
  income: Money;
  obligations: Money;
  contributions: Money;
  /** All account balances at month end, before planned purchases. */
  endBalance: Money;
  /** Cumulative money left after every protection, including bills due before the following income. */
  free: Money;
  /** New money purchases may use in this month without weakening any later month. */
  capacity: Money;
}
export interface Forecast {
  months: MonthForecast[];
  /** Part of the first month's capacity that is already in hand today. */
  availableNow: Money;
  /** True when protected commitments exceed spendable money right now. */
  inShortfall: boolean;
}

/** Projects each goal's contributions, stopping when the target is reached. */
export function contributionSchedule(input: EngineInput, months: number): Map<string, Money[]> {
  const schedule = new Map<string, Money[]>();
  for (const goal of input.goals) {
    let left = atLeastZero(money(goal.targetAmount).minus(goal.savedAmount));
    schedule.set(goal.id, Array.from({ length: months }, (_, index) => {
      const amount = index === 0 ? remainingContribution(goal) : minMoney(money(goal.monthlyContribution), left);
      left = atLeastZero(left.minus(amount));
      return amount;
    }));
  }
  return schedule;
}

export function buildForecast(input: EngineInput, horizon = DEFAULT_HORIZON_MONTHS): Forecast {
  // Committed purchases are placed by the allocator, so they are left out here to avoid double counting.
  const base: EngineInput = { ...input, committedPurchases: [] };
  const { raw, reserveGap, spendable } = safety(base);
  const schedule = [...contributionSchedule(base, horizon).values()];
  let balance = sumMoney(base.accounts.map((a) => a.balance));
  let running = spendable.minus(reserveGap);

  const months = nextMonths(base.today, horizon).map((month, index) => {
    const from = index === 0 ? base.today : startOfMonth(month);
    const to = endOfMonth(month);
    const income = upcomingIncome(base, startOfMonth(month), to, true).total;
    const obligations = totalOf(obligationsBetween(base, from, to));
    const contributions = sumMoney(schedule.map((amounts) => amounts[index] ?? ZERO));
    balance = balance.plus(income).minus(obligations);
    running = running.plus(income).minus(obligations).minus(contributions);
    const nextIncome = nextMainIncomeDate(base, to);
    const bridge = nextIncome ? totalOf(obligationsBetween(base, addDays(to, 1), addDays(nextIncome, -1))) : ZERO;
    return { month, income, obligations, contributions, endBalance: balance, free: running.minus(bridge), capacity: ZERO };
  });

  // Only the configured share of new surplus is offered to purchases; losses count in full.
  const share = base.settings.allocationPercent / 100;
  const usable = months.map(({ free }) => {
    const change = free.minus(raw);
    return raw.plus(change.isPositive() ? change.times(share) : change);
  });
  // Spending in a month lowers every later month, so capacity is capped by the tightest month ahead.
  for (let index = usable.length - 2; index >= 0; index -= 1) {
    usable[index] = minMoney(usable[index] as Money, usable[index + 1] as Money);
  }
  let previous = ZERO;
  months.forEach((month, index) => {
    const cumulative = atLeastZero(usable[index] as Money);
    month.capacity = cumulative.minus(previous);
    previous = cumulative;
  });
  return {
    months,
    availableNow: minMoney(atLeastZero(raw), months[0]?.capacity ?? ZERO),
    inShortfall: raw.isNegative(),
  };
}

export const forecastView = (forecast: Forecast) => forecast.months.map((m) => ({
  month: m.month,
  income: toAmount(m.income),
  obligations: toAmount(m.obligations),
  contributions: toAmount(m.contributions),
  endBalance: toAmount(m.endBalance),
  free: toAmount(m.free),
  purchaseCapacity: toAmount(m.capacity),
}));

export interface FundingStep { month: MonthKey; amount: string }

/**
 * Hands out each month's purchase capacity. Money is taken from the latest allowed month backwards,
 * which keeps early months free for other items while guaranteeing nothing is promised twice.
 */
export class CapacityLedger {
  private readonly left: Money[];
  readonly months: MonthKey[];

  constructor(forecast: Forecast) {
    this.left = forecast.months.map((m) => m.capacity);
    this.months = forecast.months.map((m) => m.month);
  }
  indexOf(month: MonthKey): number {
    if (this.months.length > 0 && month < (this.months[0] as MonthKey)) return 0;
    return this.months.indexOf(month);
  }
  /** Total that could be funded by the end of month `index`, honouring an optional monthly limit. */
  availableBy(index: number, monthlyLimit?: Money | null): Money {
    return sumMoney(this.left.slice(0, index + 1).map((m) => (monthlyLimit ? minMoney(m, monthlyLimit) : m)));
  }
  leftIn(index: number): Money {
    return this.left[index] ?? ZERO;
  }
  /** Reserves up to `amount`; returns the funding steps and whatever could not be covered. */
  take(index: number, amount: Money, monthlyLimit?: Money | null): { steps: FundingStep[]; uncovered: Money } {
    let needed = atLeastZero(amount);
    const steps: FundingStep[] = [];
    for (let i = index; i >= 0 && needed.gt(0); i -= 1) {
      const offered = monthlyLimit ? minMoney(this.leftIn(i), monthlyLimit) : this.leftIn(i);
      const used = minMoney(offered, needed);
      if (used.lte(0)) continue;
      this.left[i] = this.leftIn(i).minus(used);
      needed = needed.minus(used);
      steps.unshift({ month: this.months[i] as MonthKey, amount: toAmount(used) });
    }
    return { steps, uncovered: needed };
  }
}


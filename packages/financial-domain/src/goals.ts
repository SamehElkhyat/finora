import { addMonths, endOfMonth, monthOf, monthsBetween, type ISODate, type MonthKey } from './dates.js';
import { buildForecast, CapacityLedger } from './forecast.js';
import { atLeastZero, minMoney, money, ratio, sumMoney, toAmount, ZERO, type Money } from './money.js';
import type { EngineGoal, EngineInput, Message } from './types.js';

const GOAL_HORIZON_MONTHS = 60;

export type GoalFeasibility = 'COMPLETED' | 'ON_TRACK' | 'BEHIND' | 'UNREALISTIC' | 'NO_CONTRIBUTION';
export interface GoalProjection {
  goalId: string;
  name: string;
  remaining: string;
  /** 0–100. */
  progress: number;
  /** Needed each month, this month included, to reach the target by its date. */
  requiredMonthly: string | null;
  /** Based on contributions the forecast can actually fund. Null when out of reach within 5 years. */
  completionMonth: MonthKey | null;
  feasibility: GoalFeasibility;
  /** A date the current money can support, offered when the chosen one is unrealistic. */
  suggestedTargetDate: ISODate | null;
  reasons: Message[];
}

/**
 * Funds goals month by month in priority order from one shared pool, so two goals never rely on the
 * same money. A contribution is skipped, not borrowed, in a month that cannot afford it.
 */
export function projectGoals(input: EngineInput): GoalProjection[] {
  const goals = [...input.goals].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const withoutContributions: EngineInput = {
    ...input, goals: input.goals.map((g) => ({ ...g, monthlyContribution: '0' })),
    // Saving is how a reserve gets built, so an unfilled reserve target must not block contributions.
    settings: { reserveMode: 'FIXED', reserveValue: '0', allocationPercent: 100 },
  };
  const forecast = buildForecast(withoutContributions, GOAL_HORIZON_MONTHS);
  const ledger = new CapacityLedger(forecast);
  for (const purchase of input.committedPurchases) {
    const index = ledger.indexOf(purchase.month);
    if (index >= 0) ledger.take(index, money(purchase.amount));
  }

  const left = new Map(goals.map((g) => [g.id, atLeastZero(money(g.targetAmount).minus(g.savedAmount))]));
  const completed = new Map<string, number>();
  for (let index = 0; index < GOAL_HORIZON_MONTHS; index += 1) {
    for (const goal of goals) {
      const remaining = left.get(goal.id) as Money;
      if (remaining.lte(0)) continue;
      const planned = index === 0 ? atLeastZero(money(goal.monthlyContribution).minus(goal.contributedThisMonth)) : money(goal.monthlyContribution);
      const { uncovered } = ledger.take(index, minMoney(planned, remaining));
      const paid = minMoney(planned, remaining).minus(uncovered);
      const next = remaining.minus(paid);
      left.set(goal.id, next);
      if (next.lte(0)) completed.set(goal.id, index);
    }
  }
  const surplus = averageCapacity(forecast.months.slice(0, 12).map((m) => m.capacity));
  const committedElsewhere = (goal: EngineGoal) => sumMoney(goals.filter((g) => g.id !== goal.id).map((g) => g.monthlyContribution));
  return goals.map((goal) => describe(goal, input.today, completed.get(goal.id), atLeastZero(surplus.minus(committedElsewhere(goal)))));
}

const averageCapacity = (amounts: Money[]): Money => (amounts.length ? sumMoney(amounts).div(amounts.length) : ZERO);

function describe(goal: EngineGoal, today: ISODate, completedIndex: number | undefined, affordableMonthly: Money): GoalProjection {
  const target = money(goal.targetAmount);
  const saved = money(goal.savedAmount);
  const remaining = atLeastZero(target.minus(saved));
  const month = monthOf(today);
  const progress = Math.min(100, Math.floor((ratio(saved, target) ?? 1) * 100));
  const monthsLeft = goal.targetDate ? Math.max(1, monthsBetween(month, monthOf(goal.targetDate)) + 1) : null;
  const required = monthsLeft ? remaining.div(monthsLeft).toDecimalPlaces(2, 0) : null;
  const completionMonth = completedIndex === undefined ? null : addMonths(month, completedIndex);
  const base = { goalId: goal.id, name: goal.name, remaining: toAmount(remaining), progress, requiredMonthly: required ? toAmount(required) : null };

  if (remaining.isZero()) {
    return { ...base, completionMonth: month, feasibility: 'COMPLETED', suggestedTargetDate: null, reasons: [{ code: 'goal.completed', params: {} }] };
  }
  const reasons: Message[] = [];
  const isLate = goal.targetDate !== null && (completionMonth === null || completionMonth > monthOf(goal.targetDate));
  const isBeyondMeans = required !== null && required.gt(affordableMonthly);
  if (money(goal.monthlyContribution).isZero()) reasons.push({ code: 'goal.noContribution', params: {} });
  else if (completionMonth) reasons.push({ code: 'goal.completes', params: { month: completionMonth, amount: toAmount(goal.monthlyContribution) } });
  else reasons.push({ code: 'goal.notFunded', params: {} });

  let suggestedTargetDate: ISODate | null = null;
  if (isLate && required) {
    if (isBeyondMeans) {
      reasons.push({ code: 'goal.unrealistic', params: { required: toAmount(required), affordable: toAmount(affordableMonthly) } });
      if (affordableMonthly.gt(0)) {
        const months = remaining.div(affordableMonthly).ceil().toNumber();
        if (months <= GOAL_HORIZON_MONTHS * 2) suggestedTargetDate = endOfMonth(addMonths(month, months - 1));
      }
    } else reasons.push({ code: 'goal.raiseContribution', params: { required: toAmount(required) } });
  }
  const feasibility: GoalFeasibility = isLate && isBeyondMeans ? 'UNREALISTIC'
    : money(goal.monthlyContribution).isZero() ? 'NO_CONTRIBUTION'
      : isLate || completionMonth === null ? 'BEHIND' : 'ON_TRACK';
  return { ...base, completionMonth, feasibility, suggestedTargetDate, reasons };
}

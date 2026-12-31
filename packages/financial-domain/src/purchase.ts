import { endOfMonth, monthOf, occurrences, startOfMonth, type ISODate, type MonthKey } from './dates.js';
import {
  buildForecast, CapacityLedger, contributionSchedule, DEFAULT_HORIZON_MONTHS, type Forecast, type FundingStep,
} from './forecast.js';
import { atLeastZero, minMoney, money, ratio, toAmount, ZERO, type Money } from './money.js';
import { calculatePosition } from './position.js';
import { DEFAULT_WEIGHTS, scorePriority, type PriorityScore, type PriorityWeights } from './scoring.js';
import type { EngineInput, EngineWishlistItem, Message } from './types.js';

export type PurchaseAction =
  | 'BUY_NOW' | 'BUY_THIS_MONTH' | 'PLAN_NEXT_MONTH' | 'SAVE_FIRST'
  | 'POSTPONE' | 'FIND_CHEAPER_ALTERNATIVE' | 'NOT_RECOMMENDED';
export type Affordability = 'AFFORDABLE_NOW' | 'AFFORDABLE_THIS_MONTH' | 'AFFORDABLE_LATER' | 'UNAFFORDABLE';

/** Decision thresholds. They shape advice, never balances. */
export const POLICY = {
  highPriority: 60,
  lowPriority: 30,
  /** A purchase below this share of safe-to-spend is small enough not to need a strong priority. */
  smallPurchaseShare: 0.25,
  /** Low-priority items above this share of safe-to-spend are better postponed. */
  largePurchaseShare: 0.5,
  /** Beyond this many months of saving, a cheaper option or a delay makes more sense. */
  longSavingMonths: 6,
  /** Suggest a cheaper option only if at least this share of the price is within reach. */
  cheaperOptionShare: 0.4,
} as const;

export const priceInMonth = (item: Pick<EngineWishlistItem, 'price' | 'monthlyPriceChangePercent'>, index: number): Money =>
  money(item.price).times(money(1).plus(money(item.monthlyPriceChangePercent).div(100)).pow(index)).toDecimalPlaces(2);

/** Money already set aside for an item through its linked goal, by the end of month `index`. */
export function savedForItem(input: EngineInput, item: EngineWishlistItem, index: number, horizon: number): Money {
  const goal = input.goals.find((g) => g.id === item.linkedGoalId);
  if (!goal) return ZERO;
  const upcoming = contributionSchedule(input, horizon).get(goal.id) ?? [];
  return upcoming.slice(0, index + 1).reduce((total, amount) => total.plus(amount), money(goal.savedAmount));
}

export interface Fit { index: number; cost: Money; saved: Money; needed: Money }

/** Earliest month from `from` in which the item can be fully funded, or null within the horizon. */
export function findFit(
  input: EngineInput, ledger: CapacityLedger, item: EngineWishlistItem, from = 0, monthlyLimit?: Money | null,
): Fit | null {
  for (let index = from; index < ledger.months.length; index += 1) {
    const fit = costAt(input, ledger, item, index);
    if (ledger.availableBy(index, monthlyLimit).gte(fit.needed)) return fit;
  }
  return null;
}
export function costAt(input: EngineInput, ledger: CapacityLedger, item: EngineWishlistItem, index: number): Fit {
  const cost = priceInMonth(item, index);
  const saved = minMoney(savedForItem(input, item, index, ledger.months.length), cost);
  return { index, cost, saved, needed: cost.minus(saved) };
}

/** Within a month, wait for the last income that lands in it; without one, use the month's end. */
export function purchaseDate(input: EngineInput, month: MonthKey, canBuyToday: boolean): ISODate {
  if (canBuyToday) return input.today;
  const from = month === monthOf(input.today) ? input.today : startOfMonth(month);
  const dates = input.incomeSources.flatMap((s) => occurrences(s, from, endOfMonth(month))).sort();
  return dates.at(-1) ?? endOfMonth(month);
}

/** Builds a ledger with money for already committed purchases removed. */
export function ledgerWithCommitments(input: EngineInput, forecast: Forecast, exceptItemId?: string): CapacityLedger {
  const ledger = new CapacityLedger(forecast);
  for (const purchase of input.committedPurchases) {
    if (purchase.itemId === exceptItemId) continue;
    const index = ledger.indexOf(purchase.month);
    if (index >= 0) ledger.take(index, money(purchase.amount));
  }
  return ledger;
}

export interface PurchaseEvaluation {
  itemId: string;
  name: string;
  price: string;
  alreadySaved: string;
  remaining: string;
  priority: PriorityScore;
  affordability: Affordability;
  /** 0–100: how much of the price is within reach today. Separate from priority by design. */
  feasibility: number;
  action: PurchaseAction;
  suggestedMonth: MonthKey | null;
  suggestedDate: ISODate | null;
  monthsOfSaving: number | null;
  fundingSchedule: FundingStep[];
  reasons: Message[];
  constraints: Message[];
  impact: {
    safeToSpendBefore: string;
    safeToSpendAfter: string;
    balanceAfter: string;
    projectedEndOfMonthAfter: string;
    shareOfSafeToSpend: number | null;
  };
  /** The most that could be spent by the deadline, or today when there is none. */
  affordableBudget: string;
}

export interface ActionFacts {
  score: number;
  isLuxury: boolean;
  needed: Money;
  availableNow: Money;
  fitIndex: number | null;
  deadlineIndex: number | null;
  /** Most money available by the deadline, or across the whole horizon without one. */
  reachable: Money;
}

export function chooseAction(facts: ActionFacts): PurchaseAction {
  const { score, isLuxury, needed, availableNow, fitIndex, deadlineIndex, reachable } = facts;
  const cheaperIsRealistic = reachable.gte(needed.times(POLICY.cheaperOptionShare)) && reachable.gt(0);
  if (needed.lte(availableNow)) {
    const share = ratio(needed, availableNow) ?? 0;
    if (score >= POLICY.lowPriority || share <= POLICY.smallPurchaseShare) return 'BUY_NOW';
    return share > POLICY.largePurchaseShare ? 'POSTPONE' : 'BUY_THIS_MONTH';
  }
  if (fitIndex === null) return cheaperIsRealistic && score >= POLICY.lowPriority ? 'FIND_CHEAPER_ALTERNATIVE' : 'NOT_RECOMMENDED';
  const missesDeadline = deadlineIndex !== null && fitIndex > deadlineIndex;
  if (missesDeadline && score >= POLICY.highPriority && cheaperIsRealistic) return 'FIND_CHEAPER_ALTERNATIVE';
  if (isLuxury && score < POLICY.lowPriority && fitIndex > 0) return 'POSTPONE';
  if (fitIndex === 0) return 'BUY_THIS_MONTH';
  if (fitIndex === 1) return 'PLAN_NEXT_MONTH';
  if (fitIndex <= POLICY.longSavingMonths) return 'SAVE_FIRST';
  return score >= POLICY.highPriority ? 'FIND_CHEAPER_ALTERNATIVE' : 'POSTPONE';
}

/** Month offset of a deadline, clamped to the current month; null when absent or past the horizon. */
export function deadlineIndexOf(ledger: CapacityLedger, neededBy: ISODate | null): number | null {
  if (!neededBy) return null;
  const index = ledger.indexOf(monthOf(neededBy));
  return index >= 0 ? index : null;
}

export function evaluatePurchase(
  input: EngineInput, item: EngineWishlistItem, weights: PriorityWeights = DEFAULT_WEIGHTS, horizon = DEFAULT_HORIZON_MONTHS,
): PurchaseEvaluation {
  const others: EngineInput = { ...input, committedPurchases: input.committedPurchases.filter((p) => p.itemId !== item.id) };
  const forecast = buildForecast(others, horizon);
  const ledger = ledgerWithCommitments(others, forecast);
  const position = calculatePosition(others);
  const safe = money(position.safeToSpend.amount);
  const now = costAt(input, ledger, item, 0);
  const savedToday = minMoney(money(input.goals.find((g) => g.id === item.linkedGoalId)?.savedAmount ?? 0), now.cost);
  const neededToday = now.cost.minus(savedToday);
  const availableNow = minMoney(safe, minMoney(forecast.availableNow, ledger.leftIn(0)));
  const priority = scorePriority(item, input.today, weights);
  const fit = neededToday.lte(availableNow) ? { ...now, saved: savedToday, needed: neededToday } : findFit(input, ledger, item);
  const deadlineIndex = deadlineIndexOf(ledger, item.neededBy);
  const reachable = ledger.availableBy(deadlineIndex ?? horizon - 1);
  const isAffordableNow = neededToday.lte(availableNow);
  const action = chooseAction({
    score: priority.score, isLuxury: item.classification === 'LUXURY', needed: neededToday, availableNow,
    fitIndex: fit?.index ?? null, deadlineIndex, reachable,
  });

  const reasons: Message[] = [];
  const constraints: Message[] = [];
  const price = toAmount(now.cost);
  if (isAffordableNow) {
    reasons.push({ code: 'reason.fitsSafeToSpend', params: { amount: toAmount(neededToday), safe: toAmount(safe) } });
    if (action === 'POSTPONE') reasons.push({ code: 'reason.lowPriorityLargeShare', params: { score: priority.score } });
  } else {
    reasons.push({
      code: 'reason.exceedsSafeToSpend',
      params: { amount: toAmount(neededToday), safe: toAmount(availableNow), gap: toAmount(neededToday.minus(availableNow)) },
    });
    if (fit) reasons.push({ code: 'reason.fundedBy', params: { month: ledger.months[fit.index] as MonthKey, months: fit.index + 1 } });
    else constraints.push({ code: 'constraint.notWithinHorizon', params: { months: horizon, budget: toAmount(reachable) } });
  }
  if (savedToday.gt(0)) reasons.push({ code: 'reason.alreadySaved', params: { amount: toAmount(savedToday) } });
  reasons.push({ code: `reason.class.${item.classification}`, params: { score: priority.score } });
  if (forecast.inShortfall) {
    constraints.push({ code: 'constraint.shortfall', params: { amount: position.safeToSpend.shortfall } });
  }
  if (!isAffordableNow && money(position.spendableBalance).gte(neededToday)) {
    constraints.push({
      code: 'constraint.balanceIsProtected',
      params: { balance: position.spendableBalance, date: position.safeToSpend.protectedUntil },
    });
  }
  if (deadlineIndex !== null && item.neededBy && (fit === null || fit.index > deadlineIndex)) {
    constraints.push({ code: 'constraint.missesDeadline', params: { date: item.neededBy, budget: toAmount(reachable) } });
  }
  if (item.monthlyPriceChangePercent > 0 && fit && fit.index > 0) {
    constraints.push({ code: 'constraint.priceRising', params: { amount: toAmount(fit.cost), month: ledger.months[fit.index] as MonthKey } });
  }

  const month = fit ? (ledger.months[fit.index] as MonthKey) : null;
  return {
    itemId: item.id, name: item.name, price,
    alreadySaved: toAmount(savedToday), remaining: toAmount(neededToday), priority,
    affordability: isAffordableNow ? 'AFFORDABLE_NOW' : !fit ? 'UNAFFORDABLE' : fit.index === 0 ? 'AFFORDABLE_THIS_MONTH' : 'AFFORDABLE_LATER',
    feasibility: neededToday.lte(0) ? 100 : Math.min(100, Math.floor((ratio(availableNow, neededToday) ?? 0) * 100)),
    action,
    suggestedMonth: action === 'NOT_RECOMMENDED' ? null : month,
    suggestedDate: action === 'NOT_RECOMMENDED' || !month ? null : purchaseDate(input, month, isAffordableNow),
    monthsOfSaving: fit ? fit.index : null,
    fundingSchedule: fit ? ledger.take(fit.index, fit.needed).steps : [],
    reasons, constraints,
    impact: {
      safeToSpendBefore: toAmount(safe),
      safeToSpendAfter: toAmount(atLeastZero(safe.minus(neededToday))),
      balanceAfter: toAmount(money(position.actualBalance).minus(now.cost)),
      projectedEndOfMonthAfter: toAmount(money(position.projectedEndOfMonth).minus(now.cost)),
      shareOfSafeToSpend: ratio(neededToday, safe),
    },
    affordableBudget: toAmount(savedToday.plus(deadlineIndex === null ? availableNow : reachable)),
  };
}

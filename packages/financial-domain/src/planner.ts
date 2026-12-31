import type { ISODate, MonthKey } from './dates.js';
import { buildForecast, CapacityLedger, DEFAULT_HORIZON_MONTHS, type FundingStep } from './forecast.js';
import { atLeastZero, money, toAmount, type Money } from './money.js';
import { calculateSafeToSpend } from './position.js';
import {
  chooseAction, costAt, deadlineIndexOf, findFit, purchaseDate, type Fit, type PurchaseAction,
} from './purchase.js';
import { DEFAULT_WEIGHTS, scorePriority, type PriorityWeights } from './scoring.js';
import type { EngineInput, EngineWishlistItem, Message } from './types.js';

/** A decision the user made. The planner works around it and never changes it. */
export interface PlanDecision {
  itemId: string;
  /** Month chosen by the user, or accepted from a suggestion. Null leaves the timing to the planner. */
  month: MonthKey | null;
  isRejected: boolean;
  /** Most the user wants to set aside per month for this item. */
  monthlyLimit: string | null;
}
/** Raise when planning rules change, so plans calculated under the old rules are reported as outdated. */
export const PLANNER_VERSION = 2;
export type PlanStatus = 'SCHEDULED' | 'CONFLICT' | 'UNSCHEDULED' | 'REJECTED';
export interface PlanAlternative {
  type: 'CHEAPER' | 'LATER' | 'EARLIER_IF_FIRST';
  month: MonthKey | null;
  budget: string | null;
}
export interface PlannedItem {
  itemId: string;
  name: string;
  status: PlanStatus;
  action: PurchaseAction;
  score: number;
  month: MonthKey | null;
  expectedDate: ISODate | null;
  price: string;
  alreadySaved: string;
  remaining: string;
  /** Average amount to set aside in each month of the funding schedule. */
  monthlySaving: string;
  fundingSchedule: FundingStep[];
  /** Amount missing when a user-chosen month cannot be funded safely. */
  uncovered: string;
  reasons: Message[];
  alternatives: PlanAlternative[];
}
export interface PurchasePlanResult {
  items: PlannedItem[];
  months: { month: MonthKey; capacity: string; allocated: string; left: string; purchases: string }[];
}

export function generatePlan(
  input: EngineInput, items: EngineWishlistItem[], decisions: PlanDecision[] = [],
  weights: PriorityWeights = DEFAULT_WEIGHTS, horizon = DEFAULT_HORIZON_MONTHS,
): PurchasePlanResult {
  const base: EngineInput = { ...input, committedPurchases: [] };
  const forecast = buildForecast(base, horizon);
  const ledger = new CapacityLedger(forecast);
  const untouched = new CapacityLedger(forecast);
  const decisionFor = new Map(decisions.map((d) => [d.itemId, d]));
  const queue = items
    .map((item) => ({ item, decision: decisionFor.get(item.id), score: scorePriority(item, input.today, weights).score }))
    // User decisions first, then score, then the cheaper item. Ids keep ties stable.
    .sort((a, b) =>
      Number(Boolean(b.decision?.month)) - Number(Boolean(a.decision?.month))
      || b.score - a.score
      || money(a.item.price).comparedTo(b.item.price)
      || a.item.id.localeCompare(b.item.id));

  let availableNow = calculatedNow(base, forecast.availableNow);
  const planned: PlannedItem[] = [];

  for (const { item, decision, score } of queue) {
    if (decision?.isRejected) {
      planned.push(emptyItem(item, score, 'REJECTED', 'POSTPONE', [{ code: 'plan.rejected', params: {} }]));
      continue;
    }
    const limit = decision?.monthlyLimit ? money(decision.monthlyLimit) : null;
    const pinned = decision?.month ? ledger.indexOf(decision.month) : -1;
    const isPinned = pinned >= 0;
    const fit: Fit | null = isPinned ? costAt(base, ledger, item, pinned) : findFit(base, ledger, item, 0, limit);
    const deadlineIndex = deadlineIndexOf(ledger, item.neededBy);
    const reachable = ledger.availableBy(deadlineIndex ?? horizon - 1, limit);
    const today = costAt(base, ledger, item, 0);
    const canBuyToday = fit?.index === 0 && today.needed.lte(availableNow);
    const action = chooseAction({
      score, isLuxury: item.classification === 'LUXURY', needed: today.needed, availableNow,
      fitIndex: fit?.index ?? null, deadlineIndex, reachable,
    });

    if (!fit) {
      planned.push({
        ...emptyItem(item, score, 'UNSCHEDULED', action, [
          { code: 'plan.unscheduled', params: { months: horizon, budget: toAmount(reachable) } },
        ]),
        alternatives: reachable.gt(0) ? [{ type: 'CHEAPER', month: ledger.months[horizon - 1] ?? null, budget: toAmount(reachable.plus(today.saved)) }] : [],
      });
      continue;
    }

    const soloFit = findFit(base, untouched, item, 0, limit);
    const reasons: Message[] = [{ code: 'plan.priority', params: { score } }];
    const alternatives: PlanAlternative[] = [];
    const month = ledger.months[fit.index] as MonthKey;
    if (isPinned) reasons.push({ code: 'plan.yourChoice', params: { month } });
    else if (soloFit && soloFit.index < fit.index) {
      reasons.push({ code: 'plan.behindHigherPriority', params: { month } });
      alternatives.push({ type: 'EARLIER_IF_FIRST', month: ledger.months[soloFit.index] ?? null, budget: null });
    } else if (fit.index === 0) reasons.push({ code: 'plan.fitsThisMonth', params: {} });
    else reasons.push({ code: 'plan.savingNeeded', params: { month, months: fit.index + 1 } });

    if (deadlineIndex !== null && fit.index > deadlineIndex && item.neededBy) {
      reasons.push({ code: 'constraint.missesDeadline', params: { date: item.neededBy, budget: toAmount(reachable) } });
      if (reachable.gt(0)) alternatives.push({ type: 'CHEAPER', month: ledger.months[deadlineIndex] ?? null, budget: toAmount(reachable.plus(fit.saved)) });
    }
    if (fit.index + 1 < horizon && deadlineIndex === null) alternatives.push({ type: 'LATER', month: ledger.months[fit.index + 1] ?? null, budget: null });

    // A month the user picked is honoured even above their own monthly limit; a gap is reported, not hidden.
    const { steps, uncovered } = ledger.take(fit.index, fit.needed, isPinned ? null : limit);
    if (canBuyToday) availableNow = atLeastZero(availableNow.minus(fit.needed));
    if (uncovered.gt(0)) reasons.push({ code: 'plan.conflict', params: { amount: toAmount(uncovered), month } });
    planned.push({
      itemId: item.id, name: item.name, status: uncovered.gt(0) ? 'CONFLICT' : 'SCHEDULED', action: actionInPlan(action, fit.index, canBuyToday), score, month,
      expectedDate: purchaseDate(base, month, canBuyToday),
      price: toAmount(fit.cost), alreadySaved: toAmount(fit.saved), remaining: toAmount(fit.needed),
      monthlySaving: toAmount(steps.length ? fit.needed.minus(uncovered).div(steps.length) : 0),
      fundingSchedule: steps, uncovered: toAmount(uncovered), reasons, alternatives,
    });
  }

  return {
    items: planned.sort((a, b) => (a.month ?? '9999').localeCompare(b.month ?? '9999') || b.score - a.score),
    months: forecast.months.map((m, index) => ({
      month: m.month,
      capacity: toAmount(m.capacity),
      allocated: toAmount(m.capacity.minus(ledger.leftIn(index))),
      left: toAmount(ledger.leftIn(index)),
      purchases: toAmount(planned.filter((p) => p.month === m.month).reduce((total, p) => total.plus(p.price), money(0))),
    })),
  };
}

/** An item may be affordable on its own yet placed later because others come first. The advice follows the plan. */
const actionInPlan = (action: PurchaseAction, monthIndex: number, canBuyToday: boolean): PurchaseAction => {
  if (action !== 'BUY_NOW' && action !== 'BUY_THIS_MONTH') return action;
  if (monthIndex === 0) return canBuyToday ? action : 'BUY_THIS_MONTH';
  return monthIndex === 1 ? 'PLAN_NEXT_MONTH' : 'SAVE_FIRST';
};
const calculatedNow = (input: EngineInput, availableNow: Money): Money => {
  const safe = money(calculateSafeToSpend(input).amount);
  return safe.lt(availableNow) ? safe : availableNow;
};
const emptyItem = (
  item: EngineWishlistItem, score: number, status: PlanStatus, action: PurchaseAction, reasons: Message[],
): PlannedItem => ({
  itemId: item.id, name: item.name, status, action, score, month: null, expectedDate: null,
  price: toAmount(item.price), alreadySaved: '0.00', remaining: toAmount(item.price), monthlySaving: '0.00',
  fundingSchedule: [], uncovered: '0.00', reasons, alternatives: [],
});

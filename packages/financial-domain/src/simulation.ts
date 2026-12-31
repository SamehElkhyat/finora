import { addMonths, monthOf, startOfMonth, addDays, type MonthKey } from './dates.js';
import { buildForecast, DEFAULT_HORIZON_MONTHS, type Forecast } from './forecast.js';
import { projectGoals, type GoalProjection } from './goals.js';
import { money, toAmount } from './money.js';
import { generatePlan, type PlanDecision, type PurchasePlanResult } from './planner.js';
import { calculatePosition, type FinancialPosition } from './position.js';
import type { PriorityWeights } from './scoring.js';
import type { EngineInput, EngineWishlistItem, Message } from './types.js';

export type Adjustment =
  | { type: 'PURCHASE'; name: string; amount: string; monthOffset: number; wishlistItemId?: string | null }
  | { type: 'ONE_OFF_EXPENSE'; name: string; amount: string; monthOffset: number }
  | { type: 'INCOME_CHANGE'; monthlyDelta: string; monthOffset: number }
  | { type: 'EXPENSE_CHANGE'; monthlyDelta: string; monthOffset: number }
  | { type: 'EXTRA_SAVING'; monthlyAmount: string }
  | { type: 'POSTPONE_ITEM'; wishlistItemId: string; monthOffset: number };

export interface SimulationMonth { month: MonthKey; income: string; obligations: string; purchases: string; endBalance: string; safetyMargin: string }
export interface SimulationSide { position: FinancialPosition; months: SimulationMonth[]; goals: GoalProjection[]; plan: PurchasePlanResult }
export interface SimulationOutcome {
  baseline: SimulationSide;
  simulated: SimulationSide;
  difference: { safeToSpend: string; projectedEndOfMonth: string; balanceAtHorizon: string; lowestBalance: string };
  planChanges: { itemId: string; name: string; from: MonthKey | null; to: MonthKey | null }[];
  goalChanges: { goalId: string; name: string; from: MonthKey | null; to: MonthKey | null }[];
  risks: Message[];
}

const MID_MONTH_DAYS = 14;

/** Returns a changed copy of the input. The original is never touched and nothing is persisted. */
function applyAdjustments(input: EngineInput, items: EngineWishlistItem[], adjustments: Adjustment[]): EngineInput {
  const next: EngineInput = {
    ...input, accounts: [...input.accounts], bills: [...input.bills], rules: [...input.rules],
    incomeSources: [...input.incomeSources], goals: [...input.goals], committedPurchases: [...input.committedPurchases],
  };
  const month = monthOf(input.today);
  adjustments.forEach((adjustment, index) => {
    const id = `sim:${index}`;
    switch (adjustment.type) {
      case 'PURCHASE':
      case 'ONE_OFF_EXPENSE': {
        const itemId = adjustment.type === 'PURCHASE' ? adjustment.wishlistItemId : null;
        if (itemId) {
          next.committedPurchases = next.committedPurchases.filter((p) => p.itemId !== itemId);
          // Buying an item spends the goal that was saving for it, which releases that earmark.
          const goalId = items.find((item) => item.id === itemId)?.linkedGoalId;
          next.goals = next.goals.filter((goal) => goal.id !== goalId);
        }
        if (adjustment.monthOffset === 0) {
          next.accounts.push({ id, balance: toAmount(money(adjustment.amount).negated()), isSpendable: true });
        } else {
          next.bills.push({
            id, ruleId: null, name: adjustment.name, amount: adjustment.amount, paidAmount: '0', status: 'PENDING',
            dueDate: addDays(startOfMonth(addMonths(month, adjustment.monthOffset)), MID_MONTH_DAYS), isEssential: false, isDebt: false,
          });
        }
        return;
      }
      case 'INCOME_CHANGE':
        next.incomeSources.push({
          id, name: id, amount: adjustment.monthlyDelta, frequency: 'MONTHLY', isConfirmed: true, reliabilityPercent: 100, receivedDates: [],
          startDate: adjustment.monthOffset === 0 ? input.today : startOfMonth(addMonths(month, adjustment.monthOffset)),
        });
        return;
      case 'EXPENSE_CHANGE':
        next.rules.push({
          id, name: id, amount: adjustment.monthlyDelta, categoryId: id, isEssential: true, isDebt: false, tracking: 'ENVELOPE',
          frequency: 'MONTHLY', startDate: adjustment.monthOffset === 0 ? input.today : startOfMonth(addMonths(month, adjustment.monthOffset)),
        });
        return;
      case 'EXTRA_SAVING':
        next.goals.push({
          id, name: id, type: 'OTHER', savedAmount: '0', targetDate: null, contributedThisMonth: '0',
          targetAmount: toAmount(money(adjustment.monthlyAmount).times(DEFAULT_HORIZON_MONTHS)), monthlyContribution: adjustment.monthlyAmount, priority: 99,
        });
        return;
      case 'POSTPONE_ITEM':
        return; // Handled as a plan decision below.
    }
  });
  return next;
}

function side(
  input: EngineInput, items: EngineWishlistItem[], decisions: PlanDecision[], weights: PriorityWeights | undefined, horizon: number,
): SimulationSide & { forecast: Forecast } {
  const forecast = buildForecast(input, horizon);
  const plan = generatePlan(input, items, decisions, weights, horizon);
  let spent = money(0);
  return {
    position: calculatePosition(input), goals: projectGoals(input), plan, forecast,
    months: forecast.months.map((m, index) => {
      const purchases = money(plan.months[index]?.purchases ?? 0);
      spent = spent.plus(purchases);
      return {
        month: m.month, income: toAmount(m.income), obligations: toAmount(m.obligations), purchases: toAmount(purchases),
        endBalance: toAmount(m.endBalance.minus(spent)), safetyMargin: toAmount(m.free),
      };
    }),
  };
}

export function simulate(
  input: EngineInput, items: EngineWishlistItem[], decisions: PlanDecision[], adjustments: Adjustment[],
  weights?: PriorityWeights, horizon = DEFAULT_HORIZON_MONTHS,
): SimulationOutcome {
  const bought = new Set(adjustments.flatMap((a) => (a.type === 'PURCHASE' && a.wishlistItemId ? [a.wishlistItemId] : [])));
  const postponed = new Map(adjustments.flatMap((a) =>
    a.type === 'POSTPONE_ITEM' ? [[a.wishlistItemId, addMonths(monthOf(input.today), a.monthOffset)] as const] : []));
  const simulatedInput = applyAdjustments(input, items, adjustments);
  simulatedInput.committedPurchases = simulatedInput.committedPurchases.map((p) => ({ ...p, month: postponed.get(p.itemId) ?? p.month }));
  const simulatedDecisions = [
    ...decisions.filter((d) => !postponed.has(d.itemId)),
    ...[...postponed].map(([itemId, month]) => ({ itemId, month, isRejected: false, monthlyLimit: null })),
  ];
  const { forecast: _before, ...baseline } = side(input, items, decisions, weights, horizon);
  const { forecast, ...simulated } = side(simulatedInput, items.filter((i) => !bought.has(i.id)), simulatedDecisions, weights, horizon);

  const lowest = (months: SimulationMonth[]) => months.reduce((a, b) => (money(b.endBalance).lt(a.endBalance) ? b : a));
  const minus = (a: string, b: string) => toAmount(money(a).minus(b));
  const planChanges = baseline.plan.items.flatMap((item) => {
    const to = simulated.plan.items.find((s) => s.itemId === item.itemId)?.month ?? null;
    return bought.has(item.itemId) || to === item.month ? [] : [{ itemId: item.itemId, name: item.name, from: item.month, to }];
  });
  const goalChanges = baseline.goals.flatMap((goal) => {
    const to = simulated.goals.find((s) => s.goalId === goal.goalId)?.completionMonth ?? null;
    return to === goal.completionMonth ? [] : [{ goalId: goal.goalId, name: goal.name, from: goal.completionMonth, to }];
  });
  simulated.goals = simulated.goals.filter((g) => !g.goalId.startsWith('sim:'));

  const risks: Message[] = [];
  const negative = simulated.months.find((m) => money(m.endBalance).isNegative());
  if (negative) risks.push({ code: 'risk.negativeBalance', params: { month: negative.month, amount: negative.endBalance } });
  const safe = simulated.position.safeToSpend;
  if (money(safe.shortfall).gt(0)) risks.push({ code: 'risk.protectedMoneyUsed', params: { amount: safe.shortfall, date: safe.protectedUntil } });
  else if (money(safe.amount).isZero() && money(baseline.position.safeToSpend.amount).gt(0)) risks.push({ code: 'risk.safeToSpendGone', params: {} });
  const thin = forecast.months.find((m) => m.free.isNegative());
  if (thin && !negative) risks.push({ code: 'risk.reserveBreached', params: { month: thin.month, amount: toAmount(thin.free.negated()) } });
  const later = (from: MonthKey | null, to: MonthKey | null) => to === null || (from !== null && to > from);
  const delayedGoals = goalChanges.filter((g) => later(g.from, g.to));
  if (delayedGoals.length) risks.push({ code: 'risk.goalsDelayed', params: { count: delayedGoals.length } });
  const delayedItems = planChanges.filter((p) => !postponed.has(p.itemId) && later(p.from, p.to));
  if (delayedItems.length) risks.push({ code: 'risk.purchasesDelayed', params: { count: delayedItems.length } });

  return {
    baseline, simulated, planChanges, goalChanges, risks,
    difference: {
      safeToSpend: minus(simulated.position.safeToSpend.amount, baseline.position.safeToSpend.amount),
      projectedEndOfMonth: minus(simulated.position.projectedEndOfMonth, baseline.position.projectedEndOfMonth),
      balanceAtHorizon: minus(simulated.months.at(-1)?.endBalance ?? '0', baseline.months.at(-1)?.endBalance ?? '0'),
      lowestBalance: minus(lowest(simulated.months).endBalance, lowest(baseline.months).endBalance),
    },
  };
}

import { addDays, addMonths, daysBetween, monthOf } from './dates.js';
import { buildForecast } from './forecast.js';
import type { GoalProjection } from './goals.js';
import { money, ratio, toAmount } from './money.js';
import { obligationsBetween } from './obligations.js';
import type { PurchasePlanResult } from './planner.js';
import type { FinancialPosition } from './position.js';
import type { EngineInput, EngineWishlistItem, Message } from './types.js';

export type InsightSeverity = 'INFO' | 'POSITIVE' | 'WARNING' | 'CRITICAL';
export type InsightKind = 'BUDGET_WARNING' | 'UPCOMING_OBLIGATION' | 'SAVINGS_MILESTONE' | 'PURCHASE_REMINDER' | 'FINANCIAL_INSIGHT';
export interface Insight extends Message {
  kind: InsightKind;
  severity: InsightSeverity;
  /** Stable for the same finding in the same period, so it is reported once. */
  dedupeKey: string;
}
export interface InsightContext {
  input: EngineInput;
  position: FinancialPosition;
  goals: GoalProjection[];
  plan: PurchasePlanResult;
  wishlist: (EngineWishlistItem & { updatedOn: string })[];
  /** Same number of days into each month, so a partial month is compared fairly. */
  essentialSpending: { current: string; previous: string };
  budget: { discretionaryLimit: string; discretionarySpent: string };
  overBudgetCategories: { categoryId: string; name: string; spent: string; limit: string }[];
}
const OBLIGATION_NOTICE_DAYS = 7;
const STALE_ITEM_DAYS = 90;
const NOTABLE_INCREASE = 0.15;
const BUDGET_NOTICE_SHARE = 0.85;
const MILESTONES = [100, 75, 50, 25];

export function generateInsights(context: InsightContext): Insight[] {
  const { input, position, goals, plan, wishlist, essentialSpending, budget } = context;
  const { today } = input;
  const month = monthOf(today);
  const found: Insight[] = [];
  const add = (kind: InsightKind, severity: InsightSeverity, code: string, params: Message['params'], key: string) =>
    found.push({ kind, severity, code, params, dedupeKey: `${code}:${key}` });

  const negative = buildForecast(input).months.slice(0, 6).find((m) => m.endBalance.isNegative());
  if (negative) add('FINANCIAL_INSIGHT', 'CRITICAL', 'insight.negativeBalance', { month: negative.month, amount: toAmount(negative.endBalance) }, `${month}:${negative.month}`);
  if (money(position.obligations.overdue).gt(0)) add('UPCOMING_OBLIGATION', 'CRITICAL', 'insight.overdue', { amount: position.obligations.overdue }, `${month}:${position.obligations.overdue}`);
  for (const due of obligationsBetween(input, today, addDays(today, OBLIGATION_NOTICE_DAYS))) {
    if (due.kind !== 'BILL' || due.isOverdue) continue;
    add('UPCOMING_OBLIGATION', 'INFO', 'insight.obligationDue', { name: due.name, amount: toAmount(due.amount), date: due.dueDate }, due.id);
  }

  const increase = ratio(money(essentialSpending.current).minus(essentialSpending.previous), money(essentialSpending.previous));
  if (increase !== null && increase >= NOTABLE_INCREASE) {
    add('FINANCIAL_INSIGHT', 'WARNING', 'insight.essentialsUp', { percent: Math.round(increase * 100), amount: essentialSpending.current }, month);
  }
  const used = ratio(money(budget.discretionarySpent), money(budget.discretionaryLimit));
  if (used !== null && used >= BUDGET_NOTICE_SHARE) {
    const over = used > 1;
    add('BUDGET_WARNING', over ? 'CRITICAL' : 'WARNING', over ? 'insight.discretionaryOver' : 'insight.discretionaryNear', { percent: Math.round(used * 100), limit: budget.discretionaryLimit }, month);
  }
  for (const category of context.overBudgetCategories) {
    add('BUDGET_WARNING', 'WARNING', 'insight.categoryOver', { category: category.name, spent: category.spent, limit: category.limit }, `${month}:${category.categoryId}`);
  }

  for (const goal of goals) {
    const milestone = MILESTONES.find((m) => goal.progress >= m);
    if (milestone) add('SAVINGS_MILESTONE', 'POSITIVE', milestone === 100 ? 'insight.goalReached' : 'insight.goalMilestone', { name: goal.name, percent: milestone }, `${goal.goalId}:${milestone}`);
    const source = input.goals.find((g) => g.id === goal.goalId);
    const spare = money(plan.months[0]?.left ?? 0);
    if (source && goal.completionMonth && goal.completionMonth > addMonths(month, 1) && spare.gt(0) && money(source.monthlyContribution).gt(0)) {
      const extra = spare.lt(source.monthlyContribution) ? spare : money(source.monthlyContribution);
      const months = money(goal.remaining).div(extra.plus(source.monthlyContribution)).ceil().toNumber();
      const earlier = addMonths(month, months - 1);
      if (earlier < goal.completionMonth) add('FINANCIAL_INSIGHT', 'POSITIVE', 'insight.goalSooner', { name: goal.name, amount: toAmount(extra), month: earlier }, `${goal.goalId}:${month}`);
    }
  }

  const conflicts = plan.items.filter((item) => item.status === 'CONFLICT');
  if (conflicts.length) {
    const amount = conflicts.reduce((total, item) => total.plus(item.uncovered), money(0));
    add('BUDGET_WARNING', 'WARNING', 'insight.planOverBudget', { amount: toAmount(amount), count: conflicts.length }, `${month}:${toAmount(amount)}`);
  }
  for (const item of wishlist) {
    const daysLeft = item.neededBy ? daysBetween(today, item.neededBy) : null;
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) {
      add('PURCHASE_REMINDER', 'INFO', 'insight.itemDeadline', { name: item.name, date: item.neededBy as string }, `${item.id}:${item.neededBy}`);
    } else if (item.classification === 'LUXURY' && daysBetween(item.updatedOn, today) >= STALE_ITEM_DAYS) {
      add('FINANCIAL_INSIGHT', 'INFO', 'insight.itemInactive', { name: item.name, days: STALE_ITEM_DAYS }, `${item.id}:${month}`);
    }
  }
  const order: InsightSeverity[] = ['CRITICAL', 'WARNING', 'POSITIVE', 'INFO'];
  return found.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

import { Injectable } from '@nestjs/common';
import type { OverviewDto, PlanItemDto, WishlistItemInput } from '@finora/contracts';
import {
  buildForecast, calculateHealth, calculatePosition, evaluatePurchase, forecastView, money, monthOf, startOfMonth, toAmount,
  type EngineWishlistItem, type FinancialPosition, type PurchaseEvaluation,
} from '@finora/financial-domain';
import { notFound } from '../../common/errors.js';
import { EngineInputService, toEngineItem, type EngineState } from '../../core/engine-input.service.js';
import { LedgerService } from '../../core/ledger.service.js';
import { obligationInclude, toCategoryDto, toObligationDto } from '../../core/mappers.js';
import { PrismaService } from '../../core/prisma.service.js';
import { BudgetsService } from '../budgets/budgets.module.js';
import { InsightsService } from '../insights/insights.service.js';
import { PlanService } from '../purchase-planning/plan.service.js';
import { SavingsGoalsService } from '../savings-goals/savings-goals.module.js';

const EMPTY = { income: '0.00', expenses: '0.00', essential: '0.00', discretionary: '0.00' };

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService, private readonly engine: EngineInputService, private readonly ledger: LedgerService, private readonly budgets: BudgetsService,
    private readonly plans: PlanService, private readonly goals: SavingsGoalsService, private readonly insights: InsightsService,
  ) {}

  async overview(userId: string): Promise<OverviewDto> {
    const state = await this.engine.load(userId);
    const { context: { today, currency }, input } = state;
    const month = monthOf(today);
    const [totals, budget, spending, categories, upcoming, goals, plan, insights] = await Promise.all([
      this.ledger.monthTotals(userId, currency, month, month), this.budgets.get(userId, month),
      this.ledger.spendingByCategory(userId, currency, startOfMonth(month), today), this.prisma.transactionCategory.findMany({ where: { userId } }),
      this.prisma.financialObligation.findMany({ where: { userId, status: 'PENDING' }, include: obligationInclude, orderBy: { dueDate: 'asc' }, take: 6 }),
      this.goals.list(userId, state), this.plans.current(userId, state), this.insights.refresh(userId, state),
    ]);
    const actuals = totals.get(month) ?? EMPTY;
    const position = calculatePosition(input);
    const byCategory = new Map<string, ReturnType<typeof money>>();
    for (const row of spending) byCategory.set(row.categoryId, (byCategory.get(row.categoryId) ?? money(0)).plus(row.amount));
    const nextPurchases = (plan?.items ?? []).filter((i) => i.month && i.status !== 'REJECTED').slice(0, 4);
    return {
      position, upcoming: upcoming.map((o) => toObligationDto(o, today)), goals: goals.filter((g) => g.status !== 'PAUSED').slice(0, 4), nextPurchases, insights: insights.slice(0, 5),
      health: calculateHealth(input, position, {
        income: actuals.income, essentialExpenses: actuals.essential, discretionaryExpenses: actuals.discretionary, budgeted: budget.totals.budgeted, budgetSpent: budget.totals.spent,
      }),
      month: { ...actuals, budgeted: budget.totals.budgeted, budgetRemaining: budget.lines.length ? toAmount(money(budget.totals.budgeted).minus(budget.totals.spent)) : null },
      categories: categories.flatMap((c) => {
        const amount = byCategory.get(c.id);
        return amount?.gt(0) ? [{ category: toCategoryDto(c), amount: toAmount(amount) }] : [];
      }).sort((a, b) => Number(b.amount) - Number(a.amount)),
      recommendation: recommend(state, position, nextPurchases, month),
      forecast: forecastView(buildForecast(input, 6)), excludedCurrencies: state.excludedCurrencies,
    };
  }

  async safeToSpend(userId: string) { return calculatePosition((await this.engine.load(userId)).input).safeToSpend; }

  async evaluate(userId: string, request: { wishlistItemId: string } | WishlistItemInput): Promise<PurchaseEvaluation> {
    const state = await this.engine.load(userId);
    return evaluatePurchase(state.input, await this.resolveItem(userId, request), state.context.weights);
  }
  private async resolveItem(userId: string, request: { wishlistItemId: string } | WishlistItemInput): Promise<EngineWishlistItem> {
    if (!('wishlistItemId' in request)) {
      return { ...request, id: 'draft', priorityOverride: request.priorityOverride ?? null, neededBy: request.neededBy ?? null, linkedGoalId: null };
    }
    const item = await this.prisma.wishlistItem.findFirst({ where: { id: request.wishlistItemId, userId, status: { not: 'PURCHASED' } }, include: { goal: { select: { id: true } } } });
    if (!item) throw notFound('Wishlist item');
    return toEngineItem(item);
  }
}

/** One headline for the dashboard: urgent problems first, then the most useful next step. */
function recommend(state: EngineState, position: FinancialPosition, next: PlanItemDto[], month: string): OverviewDto['recommendation'] {
  const none = { action: null, itemName: null };
  const { safeToSpend } = position;
  if (!state.input.incomeSources.length && !state.input.rules.length && money(position.actualBalance).isZero()) return { code: 'advice.start', params: {}, ...none };
  if (money(position.obligations.overdue).gt(0)) return { code: 'advice.overdue', params: { amount: position.obligations.overdue }, ...none };
  if (money(safeToSpend.shortfall).gt(0)) return { code: 'advice.shortfall', params: { amount: safeToSpend.shortfall, date: safeToSpend.protectedUntil }, ...none };
  const top = next.filter((i) => i.status === 'SCHEDULED').sort((a, b) => b.score - a.score)[0];
  if (top?.month) {
    const about = { action: top.action, itemName: top.name };
    if (top.action === 'BUY_NOW') return { code: 'advice.buyNow', params: { name: top.name, price: top.price }, ...about };
    const share = top.fundingSchedule.find((step) => step.month === month);
    if (share) return { code: 'advice.saveFor', params: { name: top.name, amount: share.amount, month: top.month }, ...about };
    return { code: 'advice.waitFor', params: { name: top.name, month: top.month }, ...about };
  }
  return { code: 'advice.steady', params: { safe: safeToSpend.amount }, ...none };
}

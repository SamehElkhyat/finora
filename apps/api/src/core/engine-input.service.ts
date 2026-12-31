import { Injectable } from '@nestjs/common';
import {
  addDays, monthOf, money, occurrences, priceInMonth, savedForItem, startOfMonth, toAmount, monthsBetween, DEFAULT_HORIZON_MONTHS,
  type EngineInput, type EngineWishlistItem, type PlanDecision,
} from '@finora/financial-domain';
import type { WishlistItem } from '../generated/prisma/client.js';
import { LedgerService, sumAmounts } from './ledger.service.js';
import { ObligationScheduler } from './obligation-scheduler.service.js';
import { PrismaService } from './prisma.service.js';
import { UserContextService, type UserContext } from './user-context.service.js';
import { amountOf, isoOrNull, toDate, toIso } from './values.js';

export interface EngineState {
  context: UserContext;
  input: EngineInput;
  /** Active wishlist items in the user's currency. */
  items: EngineWishlistItem[];
  decisions: PlanDecision[];
  excludedCurrencies: string[];
}

export const toEngineItem = (item: WishlistItem & { goal: { id: string } | null }): EngineWishlistItem => ({
  id: item.id, name: item.name, price: amountOf(item.price), classification: item.classification, necessity: item.necessity, urgency: item.urgency,
  personalImportance: item.personalImportance, postponementImpact: item.postponementImpact, priorityOverride: item.priorityOverride,
  neededBy: isoOrNull(item.neededBy), monthlyPriceChangePercent: item.monthlyPriceChangePercent.toNumber(), linkedGoalId: item.goal?.id ?? null,
});

/** Turns database records into the engine's plain input. The only bridge between storage and calculations. */
@Injectable()
export class EngineInputService {
  constructor(
    private readonly prisma: PrismaService, private readonly contexts: UserContextService,
    private readonly ledger: LedgerService, private readonly scheduler: ObligationScheduler,
  ) {}

  async load(userId: string): Promise<EngineState> {
    const context = await this.contexts.get(userId);
    const { today, currency } = context;
    await this.scheduler.materialise(userId, today);
    const monthStart = startOfMonth(monthOf(today));
    const live = { voidedAt: null };

    const [profile, accounts, balances, sources, received, obligations, rules, spending, goals, contributions, wishlist, planItems] = await Promise.all([
      this.prisma.financialProfile.findUniqueOrThrow({ where: { userId } }),
      this.prisma.financialAccount.findMany({ where: { userId, archivedAt: null } }),
      this.ledger.balances(userId),
      this.prisma.incomeSource.findMany({
        where: { userId, isActive: true },
        include: { transactions: { where: { ...live, incomeOccurrenceDate: { gte: toDate(monthStart) } }, select: { incomeOccurrenceDate: true } } },
      }),
      this.prisma.transaction.aggregate({ where: { userId, currency, ...live, type: 'INCOME', date: { gte: toDate(monthStart) } }, _sum: { amount: true } }),
      this.prisma.financialObligation.findMany({
        where: { userId, OR: [{ status: 'PENDING' }, { dueDate: { gte: toDate(monthStart) } }] },
        include: { payments: { where: live, select: { amount: true } }, category: { select: { isDebt: true } } },
      }),
      this.prisma.recurringExpense.findMany({ where: { userId, isActive: true }, include: { category: { select: { isDebt: true } } } }),
      this.ledger.envelopeSpending(userId, currency, monthStart, today),
      this.prisma.savingsGoal.findMany({ where: { userId, currency, status: { not: 'ARCHIVED' } } }),
      this.prisma.savingsContribution.findMany({ where: { userId, goal: { status: { not: 'ARCHIVED' } } }, select: { goalId: true, amount: true, date: true } }),
      this.prisma.wishlistItem.findMany({ where: { userId, status: 'ACTIVE', currency }, include: { goal: { select: { id: true } } } }),
      this.prisma.purchasePlanItem.findMany({ where: { plan: { userId, isActive: true }, wishlistItem: { status: 'ACTIVE' } } }),
    ]);

    // An envelope only counts spending from the day it started.
    const envelopeStart = new Map<string, string>();
    for (const rule of rules.filter((r) => r.tracking === 'ENVELOPE')) {
      const from = [toIso(rule.startDate), toIso(rule.effectiveFrom)].reduce((a, b) => (a > b ? a : b));
      const known = envelopeStart.get(rule.categoryId);
      if (!known || from < known) envelopeStart.set(rule.categoryId, from);
    }
    const envelopeSpending: Record<string, string> = {};
    for (const row of spending) {
      const from = envelopeStart.get(row.categoryId);
      if (!from || toIso(row.date) < from) continue;
      envelopeSpending[row.categoryId] = toAmount(money(envelopeSpending[row.categoryId] ?? 0).plus(row.amount));
    }

    const usable = accounts.filter((a) => a.currency === currency);
    const input: EngineInput = {
      today, currency, envelopeSpending,
      accounts: usable.map((a) => ({ id: a.id, balance: balances.get(a.id) ?? '0', isSpendable: a.isSpendable })),
      incomeSources: sources.map((s) => {
        const schedule = { frequency: s.frequency, intervalDays: s.intervalDays, startDate: toIso(s.startDate), endDate: isoOrNull(s.endDate) };
        // Paydays before the source was added are already part of the balances the user entered.
        const beforeTracking = occurrences(schedule, monthStart, addDays(toIso(s.effectiveFrom), -1));
        return {
          ...schedule, id: s.id, name: s.name, amount: amountOf(s.amount), isConfirmed: s.isConfirmed, reliabilityPercent: s.reliabilityPercent,
          receivedDates: [...beforeTracking, ...s.transactions.flatMap((t) => (t.incomeOccurrenceDate ? [toIso(t.incomeOccurrenceDate)] : []))],
        };
      }),
      receivedIncomeThisMonth: amountOf(received._sum.amount),
      bills: obligations.map((o) => ({
        id: o.id, ruleId: o.recurringExpenseId, name: o.name, amount: amountOf(o.amount), paidAmount: sumAmounts(o.payments.map((p) => amountOf(p.amount))),
        dueDate: toIso(o.dueDate), status: o.status, isEssential: o.isEssential, isDebt: o.category.isDebt,
      })),
      rules: rules.map((r) => ({
        id: r.id, name: r.name, amount: amountOf(r.amount), categoryId: r.categoryId, isEssential: r.isEssential, isDebt: r.category.isDebt, tracking: r.tracking,
        frequency: r.frequency, intervalDays: r.intervalDays, endDate: isoOrNull(r.endDate),
        startDate: r.tracking === 'ENVELOPE' && r.effectiveFrom > r.startDate ? toIso(r.effectiveFrom) : toIso(r.startDate),
      })),
      goals: goals.map((g) => {
        const own = contributions.filter((c) => c.goalId === g.id);
        return {
          id: g.id, name: g.name, type: g.type, targetAmount: amountOf(g.targetAmount), targetDate: isoOrNull(g.targetDate), priority: g.priority,
          monthlyContribution: g.status === 'ACTIVE' ? amountOf(g.monthlyContribution) : '0.00',
          savedAmount: sumAmounts(own.map((c) => amountOf(c.amount))),
          contributedThisMonth: sumAmounts(own.filter((c) => toIso(c.date) >= monthStart).map((c) => amountOf(c.amount))),
        };
      }),
      committedPurchases: [],
      settings: { reserveMode: profile.reserveMode, reserveValue: amountOf(profile.reserveValue), allocationPercent: profile.allocationPercent },
    };

    const items = wishlist.map(toEngineItem);
    const decisions: PlanDecision[] = planItems
      .filter((p) => p.decision !== 'SUGGESTED' || p.isLocked || p.isUserMonth || p.monthlyLimit)
      .map((p) => ({
        itemId: p.wishlistItemId, isRejected: p.decision === 'REJECTED', monthlyLimit: p.monthlyLimit ? amountOf(p.monthlyLimit) : null,
        month: p.decision === 'ACCEPTED' || p.isLocked || p.isUserMonth ? p.month : null,
      }));
    input.committedPurchases = decisions.flatMap((decision) => {
      const item = items.find((i) => i.id === decision.itemId);
      if (!item || !decision.month || decision.isRejected) return [];
      const index = Math.max(0, monthsBetween(monthOf(today), decision.month));
      const due = priceInMonth(item, index).minus(savedForItem(input, item, index, DEFAULT_HORIZON_MONTHS));
      return due.gt(0) ? [{ itemId: item.id, name: item.name, amount: toAmount(due), month: decision.month }] : [];
    });
    return { context, input, items, decisions, excludedCurrencies: [...new Set(accounts.filter((a) => a.currency !== currency).map((a) => a.currency))] };
  }
}

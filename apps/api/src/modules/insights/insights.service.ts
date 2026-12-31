import { Injectable } from '@nestjs/common';
import type { InsightDto, NotificationDto, Paginated } from '@finora/contracts';
import {
  addMonths, calculatePosition, daysInMonth, generateInsights, generatePlan, monthOf, projectGoals, startOfMonth, toAmount, money, type Insight, type InsightKind, type InsightSeverity,
} from '@finora/financial-domain';
import { notFound } from '../../common/errors.js';
import { EngineInputService, type EngineState } from '../../core/engine-input.service.js';
import { LedgerService, sumAmounts } from '../../core/ledger.service.js';
import { json, PrismaService } from '../../core/prisma.service.js';
import { toIso } from '../../core/values.js';
import type { FinancialInsight, Notification } from '../../generated/prisma/client.js';
import { BudgetsService } from '../budgets/budgets.module.js';

/** Shown on the insights page, but not worth interrupting someone for. */
const QUIET_CODES = new Set(['insight.goalSooner', 'insight.itemInactive']);
const WEEK_MS = 7 * 24 * 60 * 60_000;

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService, private readonly engine: EngineInputService, private readonly ledger: LedgerService, private readonly budgets: BudgetsService,
  ) {}

  /** Recalculates insights from current records. Existing findings are kept, so nothing is reported twice. */
  async refresh(userId: string, loaded?: EngineState): Promise<InsightDto[]> {
    const state = loaded ?? (await this.engine.load(userId));
    const { context: { today, currency, weights }, input, items, decisions } = state;
    const month = monthOf(today);
    const previousMonth = addMonths(month, -1);
    const samePointLastMonth = `${previousMonth}-${String(Math.min(Number(today.slice(8)), daysInMonth(previousMonth))).padStart(2, '0')}`;
    const [current, previous, budget, updated] = await Promise.all([
      this.ledger.spendingByCategory(userId, currency, startOfMonth(month), today),
      this.ledger.spendingByCategory(userId, currency, startOfMonth(previousMonth), samePointLastMonth),
      this.budgets.get(userId, month),
      this.prisma.wishlistItem.findMany({ where: { userId, status: 'ACTIVE' }, select: { id: true, updatedAt: true } }),
    ]);
    const essential = (rows: typeof current) => sumAmounts(rows.filter((r) => r.isEssential).map((r) => r.amount));
    const updatedOn = new Map(updated.map((u) => [u.id, toIso(u.updatedAt)]));
    const found = generateInsights({
      input, position: calculatePosition(input), goals: projectGoals(input), plan: generatePlan(input, items, decisions, weights),
      wishlist: items.map((item) => ({ ...item, updatedOn: updatedOn.get(item.id) ?? today })),
      essentialSpending: { current: essential(current), previous: essential(previous) },
      budget: { discretionaryLimit: budget.totals.discretionaryBudgeted, discretionarySpent: budget.totals.discretionarySpent },
      overBudgetCategories: budget.lines.filter((l) => money(l.spent).gt(l.amount)).map((l) => ({ categoryId: l.category.id, name: l.category.name, spent: l.spent, limit: l.amount })),
    });
    const keys = found.map((f) => f.dedupeKey);
    const known = new Set((await this.prisma.financialInsight.findMany({ where: { userId, dedupeKey: { in: keys } }, select: { dedupeKey: true } })).map((i) => i.dedupeKey));
    const fresh = found.filter((f) => !known.has(f.dedupeKey));
    await this.prisma.$transaction([
      this.prisma.financialInsight.createMany({ data: fresh.map(({ kind, severity, code, params, dedupeKey }) => ({ userId, kind, severity, code, params: json(params), dedupeKey })), skipDuplicates: true }),
      this.prisma.financialInsight.updateMany({ where: { userId, dedupeKey: { in: keys }, isCurrent: false }, data: { isCurrent: true } }),
      this.prisma.financialInsight.updateMany({ where: { userId, dedupeKey: { notIn: keys }, isCurrent: true }, data: { isCurrent: false } }),
    ]);
    await this.notify(userId, found);
    const rows = await this.prisma.financialInsight.findMany({ where: { userId, isCurrent: true, dismissedAt: null } });
    return rows.map(toInsightDto).sort((a, b) => keys.indexOf(dedupeOf(rows, a.id)) - keys.indexOf(dedupeOf(rows, b.id)));
  }

  private async notify(userId: string, insights: Insight[]): Promise<void> {
    const preference = await this.prisma.userPreference.findUniqueOrThrow({ where: { userId } });
    if (preference.notificationFrequency === 'OFF') return;
    const relevant = insights.filter((i) => !QUIET_CODES.has(i.code) && !preference.mutedNotifications.includes(i.kind));
    if (!relevant.length) return;
    if (preference.notificationFrequency === 'WEEKLY') {
      const recent = await this.prisma.notification.count({ where: { userId, createdAt: { gt: new Date(Date.now() - WEEK_MS) }, type: { not: 'MONTHLY_SUMMARY' } } });
      if (recent > 0) return;
    }
    await this.prisma.notification.createMany({ data: relevant.map((i) => ({ userId, type: i.kind, code: i.code, params: json(i.params), dedupeKey: i.dedupeKey })), skipDuplicates: true });
  }

  async monthlySummary(userId: string): Promise<void> {
    const { context: { today, currency } } = await this.engine.load(userId);
    const preference = await this.prisma.userPreference.findUniqueOrThrow({ where: { userId } });
    if (preference.notificationFrequency === 'OFF' || preference.mutedNotifications.includes('MONTHLY_SUMMARY')) return;
    const month = addMonths(monthOf(today), -1);
    const totals = (await this.ledger.monthTotals(userId, currency, month, month)).get(month);
    if (!totals) return;
    const params = { month, income: totals.income, expenses: totals.expenses, net: toAmount(money(totals.income).minus(totals.expenses)) };
    await this.prisma.notification.createMany({ data: [{ userId, type: 'MONTHLY_SUMMARY', code: 'notification.monthlySummary', params, dedupeKey: `summary:${month}` }], skipDuplicates: true });
  }

  /** Stores today's figures. The first snapshot of a day wins; later runs leave it alone. */
  async snapshot(userId: string): Promise<void> {
    const { input } = await this.engine.load(userId);
    const position = calculatePosition(input);
    await this.prisma.financialSnapshot.createMany({
      data: [{ userId, date: new Date(`${input.today}T00:00:00Z`), currency: input.currency, actualBalance: position.actualBalance, safeToSpend: position.safeToSpend.amount, projectedEndOfMonth: position.projectedEndOfMonth, position: json(position) }],
      skipDuplicates: true,
    });
  }

  async dismiss(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.financialInsight.updateMany({ where: { id, userId }, data: { dismissedAt: new Date() } });
    if (count === 0) throw notFound('Insight');
  }

  async notifications(userId: string, query: { page: number; pageSize: number; unreadOnly?: boolean | undefined }): Promise<Paginated<NotificationDto> & { unread: number }> {
    const where = { userId, ...(query.unreadOnly ? { readAt: null } : {}) };
    const [total, unread, rows] = await Promise.all([
      this.prisma.notification.count({ where }), this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
    ]);
    return { items: rows.map(toNotificationDto), total, unread, page: query.page, pageSize: query.pageSize };
  }
  async markRead(userId: string, id?: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
  }
}
const dedupeOf = (rows: FinancialInsight[], id: string) => rows.find((r) => r.id === id)?.dedupeKey ?? '';
const toInsightDto = (i: FinancialInsight): InsightDto => ({
  id: i.id, kind: i.kind as InsightKind, severity: i.severity as InsightSeverity, code: i.code, params: i.params as InsightDto['params'], createdAt: i.createdAt.toISOString(),
});
const toNotificationDto = (n: Notification): NotificationDto => ({
  id: n.id, type: n.type, code: n.code, params: n.params as NotificationDto['params'], readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString(),
});

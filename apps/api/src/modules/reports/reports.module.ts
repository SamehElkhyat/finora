import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { monthlyReportQuerySchema, reportQuerySchema, type MonthlyReportDto, type ReportDto, type ReportMonth } from '@finora/contracts';
import { addMonths, endOfMonth, money, monthOf, monthsBetween, startOfMonth, toAmount, type MonthKey } from '@finora/financial-domain';
import { invalidField } from '../../common/errors.js';
import { UserId, ZodQuery } from '../../common/http.js';
import { LedgerService, sumAmounts } from '../../core/ledger.service.js';
import { toCategoryDto } from '../../core/mappers.js';
import { PrismaService } from '../../core/prisma.service.js';
import { UserContextService } from '../../core/user-context.service.js';
import { amountOf, toDate, toIso } from '../../core/values.js';

const MAX_MONTHS = 60;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly contexts: UserContextService, private readonly ledger: LedgerService) {}

  async range(userId: string, from: MonthKey, to: MonthKey): Promise<ReportDto> {
    if (monthsBetween(from, to) >= MAX_MONTHS) throw invalidField('from', 'tooBig');
    const { currency } = await this.contexts.get(userId);
    const [start, end] = [startOfMonth(from), endOfMonth(to)];
    const during = { gte: toDate(start), lte: toDate(end) };
    const [totals, spending, categories, contributions, budgets, purchases] = await Promise.all([
      this.ledger.monthTotals(userId, currency, from, to), this.ledger.spendingByCategory(userId, currency, start, end), this.prisma.transactionCategory.findMany({ where: { userId } }),
      this.prisma.savingsContribution.findMany({ where: { userId, date: during, goal: { currency } }, select: { amount: true, date: true } }),
      this.prisma.monthlyBudget.findMany({ where: { userId, currency, month: { gte: from, lte: to } } }),
      this.prisma.purchaseRecord.findMany({ where: { userId, transaction: { currency }, OR: [{ purchasedOn: during }, { plannedMonth: { gte: from, lte: to } }] }, orderBy: { purchasedOn: 'desc' } }),
    ]);
    const months = Array.from({ length: monthsBetween(from, to) + 1 }, (_, index): ReportMonth => {
      const month = addMonths(from, index);
      const t = totals.get(month) ?? { income: '0.00', expenses: '0.00', essential: '0.00', discretionary: '0.00' };
      const lines = budgets.filter((b) => b.month === month);
      const budgetedIds = new Set(lines.map((l) => l.categoryId));
      return {
        month, ...t, net: toAmount(money(t.income).minus(t.expenses)),
        saved: sumAmounts(contributions.filter((c) => monthOf(toIso(c.date)) === month).map((c) => amountOf(c.amount))),
        budgeted: sumAmounts(lines.map((l) => amountOf(l.amount))),
        budgetSpent: sumAmounts(spending.filter((s) => s.month === month && budgetedIds.has(s.categoryId)).map((s) => s.amount)),
        planned: sumAmounts(purchases.filter((p) => p.plannedMonth === month).map((p) => amountOf(p.plannedPrice))),
        purchased: sumAmounts(purchases.filter((p) => monthOf(toIso(p.purchasedOn)) === month).map((p) => amountOf(p.actualPrice))),
      };
    });
    return {
      currency, from, to, months,
      categories: categories.map((c) => ({ category: toCategoryDto(c), amount: sumAmounts(spending.filter((s) => s.categoryId === c.id).map((s) => s.amount)) }))
        .filter((c) => Number(c.amount) !== 0).sort((a, b) => Number(b.amount) - Number(a.amount)),
      totals: { income: sumAmounts(months.map((m) => m.income)), expenses: sumAmounts(months.map((m) => m.expenses)), net: sumAmounts(months.map((m) => m.net)), saved: sumAmounts(months.map((m) => m.saved)) },
      purchases: purchases.map((p) => ({ name: p.name, planned: amountOf(p.plannedPrice), actual: amountOf(p.actualPrice), plannedMonth: p.plannedMonth, date: toIso(p.purchasedOn) })),
    };
  }

  async monthly(userId: string, month: MonthKey): Promise<MonthlyReportDto> {
    const report = await this.range(userId, addMonths(month, -1), month);
    const [accounts, balances, own] = await Promise.all([
      this.prisma.financialAccount.findMany({ where: { userId, currency: report.currency } }), this.ledger.balances(userId, endOfMonth(month)), this.range(userId, month, month),
    ]);
    return {
      ...(report.months[1] as ReportMonth), previous: report.months[0] as ReportMonth, currency: report.currency, categories: own.categories,
      closingBalance: sumAmounts(accounts.map((a) => balances.get(a.id) ?? '0')),
    };
  }
}

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get() range(@UserId() userId: string, @ZodQuery(reportQuerySchema) query: { from: string; to: string }) { return this.reports.range(userId, query.from, query.to); }
  @Get('monthly') monthly(@UserId() userId: string, @ZodQuery(monthlyReportQuerySchema) query: { month: string }) { return this.reports.monthly(userId, query.month); }
}
@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}

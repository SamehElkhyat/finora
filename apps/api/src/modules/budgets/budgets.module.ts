import { Controller, Get, Injectable, Module, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { budgetQuerySchema, saveBudgetSchema, type BudgetDto } from '@finora/contracts';
import { addMonths, endOfMonth, money, monthOf, startOfMonth, toAmount, type MonthKey } from '@finora/financial-domain';
import type { z } from 'zod';
import { notFound } from '../../common/errors.js';
import { UserId, ZodBody, ZodQuery } from '../../common/http.js';
import { LedgerService, sumAmounts } from '../../core/ledger.service.js';
import { toCategoryDto } from '../../core/mappers.js';
import { PrismaService } from '../../core/prisma.service.js';
import { UserContextService } from '../../core/user-context.service.js';
import { amountOf } from '../../core/values.js';

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService, private readonly contexts: UserContextService, private readonly ledger: LedgerService) {}

  async get(userId: string, requested?: MonthKey): Promise<BudgetDto> {
    const { currency, today } = await this.contexts.get(userId);
    const month = requested ?? monthOf(today);
    const [budgets, spending, categories] = await Promise.all([
      this.prisma.monthlyBudget.findMany({ where: { userId, month, currency }, include: { category: true }, orderBy: { category: { createdAt: 'asc' } } }),
      this.ledger.spendingByCategory(userId, currency, startOfMonth(month), endOfMonth(month)),
      this.prisma.transactionCategory.findMany({ where: { userId, kind: 'EXPENSE' } }),
    ]);
    const spentIn = (id: string) => sumAmounts(spending.filter((s) => s.categoryId === id).map((s) => s.amount));
    const lines = budgets.map((b) => ({ category: toCategoryDto(b.category), amount: amountOf(b.amount), spent: spentIn(b.categoryId) }));
    const budgetedIds = new Set(budgets.map((b) => b.categoryId));
    const essentialBudgeted = sumAmounts(lines.filter((l) => l.category.isEssential).map((l) => l.amount));
    const budgeted = sumAmounts(lines.map((l) => l.amount));
    return {
      month, lines,
      unbudgeted: categories.filter((c) => !budgetedIds.has(c.id)).map((c) => ({ category: toCategoryDto(c), spent: spentIn(c.id) })).filter((c) => Number(c.spent) !== 0),
      totals: {
        budgeted, essentialBudgeted, spent: sumAmounts(lines.map((l) => l.spent)), discretionaryBudgeted: toAmount(money(budgeted).minus(essentialBudgeted)),
        discretionarySpent: sumAmounts(lines.filter((l) => !l.category.isEssential).map((l) => l.spent)),
      },
    };
  }
  /** Replaces the month's budget. A zero or missing line removes it. */
  async save(userId: string, input: z.infer<typeof saveBudgetSchema>): Promise<BudgetDto> {
    const { currency } = await this.contexts.get(userId);
    const lines = [...new Map(input.lines.map((l) => [l.categoryId, l])).values()].filter((l) => Number(l.amount) > 0);
    await this.prisma.$transaction(async (tx) => {
      const owned = await tx.transactionCategory.count({ where: { userId, kind: 'EXPENSE', id: { in: lines.map((l) => l.categoryId) } } });
      if (owned !== lines.length) throw notFound('Category');
      await tx.monthlyBudget.deleteMany({ where: { userId, month: input.month } });
      await tx.monthlyBudget.createMany({ data: lines.map((l) => ({ userId, currency, month: input.month, categoryId: l.categoryId, amount: l.amount })) });
    });
    return this.get(userId, input.month);
  }
  /** Fills categories that have no budget yet from the month before. */
  async copyPrevious(userId: string, requested?: MonthKey): Promise<BudgetDto> {
    const { today } = await this.contexts.get(userId);
    const month = requested ?? monthOf(today);
    const previous = await this.prisma.monthlyBudget.findMany({ where: { userId, month: addMonths(month, -1), category: { archivedAt: null } } });
    await this.prisma.monthlyBudget.createMany({ data: previous.map(({ categoryId, amount, currency }) => ({ userId, categoryId, amount, currency, month })), skipDuplicates: true });
    return this.get(userId, month);
  }
}

type MonthInput = z.infer<typeof budgetQuerySchema>;
@ApiTags('budgets')
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}
  @Get() get(@UserId() userId: string, @ZodQuery(budgetQuerySchema) query: MonthInput) { return this.budgets.get(userId, query.month); }
  @Put() save(@UserId() userId: string, @ZodBody(saveBudgetSchema) body: z.infer<typeof saveBudgetSchema>) { return this.budgets.save(userId, body); }
  @Post('copy-previous') copy(@UserId() userId: string, @ZodBody(budgetQuerySchema) body: MonthInput) { return this.budgets.copyPrevious(userId, body.month); }
}
@Module({ controllers: [BudgetsController], providers: [BudgetsService], exports: [BudgetsService] })
export class BudgetsModule {}

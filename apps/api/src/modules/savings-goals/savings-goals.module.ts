import { Controller, Delete, Get, HttpCode, Injectable, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { contributionSchema, savingsGoalSchema, updateSavingsGoalSchema, type ContributionDto, type SavingsGoalDto, type SavingsGoalInput } from '@finora/contracts';
import { money, projectGoals } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors.js';
import { Id, IdempotencyKey, UserId, ZodBody } from '../../common/http.js';
import { AuditService } from '../../core/audit.service.js';
import { EngineInputService, type EngineState } from '../../core/engine-input.service.js';
import { isUniqueViolation, lockOwned, PrismaService } from '../../core/prisma.service.js';
import { assertNotFuture, UserContextService } from '../../core/user-context.service.js';
import { amountOf, dateOrNull, defined, isoOrNull, toDate, toIso } from '../../core/values.js';

@Injectable()
export class SavingsGoalsService {
  constructor(private readonly prisma: PrismaService, private readonly engine: EngineInputService, private readonly contexts: UserContextService, private readonly audit: AuditService) {}

  async list(userId: string, loaded?: EngineState): Promise<SavingsGoalDto[]> {
    const [state, goals] = await Promise.all([
      loaded ?? this.engine.load(userId),
      this.prisma.savingsGoal.findMany({ where: { userId, status: { not: 'ARCHIVED' } }, include: { wishlistItem: { select: { id: true, name: true } } }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const projections = new Map(projectGoals(state.input).map((p) => [p.goalId, p]));
    const saved = new Map(state.input.goals.map((g) => [g.id, g.savedAmount]));
    return goals.map((g) => ({
      id: g.id, name: g.name, type: g.type, targetAmount: amountOf(g.targetAmount), savedAmount: saved.get(g.id) ?? '0.00', targetDate: isoOrNull(g.targetDate),
      monthlyContribution: amountOf(g.monthlyContribution), priority: g.priority, status: g.status, wishlistItem: g.wishlistItem, projection: projections.get(g.id) ?? null,
    }));
  }
  private async assertItem(userId: string, id: string | null | undefined) {
    if (id && !(await this.prisma.wishlistItem.count({ where: { id, userId } }))) throw notFound('Wishlist item');
  }
  async create(userId: string, input: SavingsGoalInput): Promise<{ id: string }> {
    const { currency } = await this.contexts.get(userId);
    await this.assertItem(userId, input.wishlistItemId);
    const { targetDate, ...rest } = input;
    const { id } = await this.prisma.savingsGoal.create({ data: { ...defined(rest), userId, currency, targetDate: dateOrNull(targetDate) } }).catch(itemTaken);
    return { id };
  }
  async update(userId: string, id: string, input: z.infer<typeof updateSavingsGoalSchema>): Promise<void> {
    await this.assertItem(userId, input.wishlistItemId);
    const { targetDate, ...rest } = input;
    const { count } = await this.prisma.savingsGoal.updateMany({ where: { id, userId }, data: { ...defined(rest), ...(targetDate !== undefined ? { targetDate: dateOrNull(targetDate) } : {}) } }).catch(itemTaken);
    if (count === 0) throw notFound('Savings goal');
  }
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.savingsGoal.deleteMany({ where: { id, userId } });
    if (count === 0) throw notFound('Savings goal');
  }

  async contributions(userId: string, goalId: string): Promise<ContributionDto[]> {
    if (!(await this.prisma.savingsGoal.count({ where: { id: goalId, userId } }))) throw notFound('Savings goal');
    const rows = await this.prisma.savingsContribution.findMany({ where: { goalId, userId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 100 });
    return rows.map((c) => ({ id: c.id, amount: amountOf(c.amount), date: toIso(c.date), notes: c.notes }));
  }
  async contribute(userId: string, goalId: string, input: z.infer<typeof contributionSchema>, key: string | null): Promise<void> {
    assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockOwned(tx, 'SavingsGoal', goalId, userId);
        if (key && (await tx.savingsContribution.count({ where: { userId, idempotencyKey: key } }))) return;
        const goal = await tx.savingsGoal.findUniqueOrThrow({ where: { id: goalId } });
        const { _sum } = await tx.savingsContribution.aggregate({ where: { goalId }, _sum: { amount: true } });
        const saved = money(amountOf(_sum.amount)).plus(input.amount);
        if (saved.isNegative()) throw new AppError('WITHDRAWAL_EXCEEDS_SAVED');
        await tx.savingsContribution.create({ data: { userId, goalId, amount: input.amount, date: toDate(input.date), notes: input.notes ?? null, idempotencyKey: key } });
        const isComplete = saved.gte(amountOf(goal.targetAmount));
        if (isComplete && goal.status === 'ACTIVE') await tx.savingsGoal.update({ where: { id: goalId }, data: { status: 'COMPLETED' } });
        if (!isComplete && goal.status === 'COMPLETED') await tx.savingsGoal.update({ where: { id: goalId }, data: { status: 'ACTIVE' } });
        await this.audit.log(userId, 'goal.contribution', 'SavingsGoal', goalId, tx);
      });
    } catch (error) {
      if (!(key && isUniqueViolation(error))) throw error;
    }
  }
}
const itemTaken = (error: unknown): never => { throw isUniqueViolation(error) ? new AppError('CONFLICT', 'Another goal is already linked to this item') : error; };

@ApiTags('savings-goals')
@Controller('savings-goals')
export class SavingsGoalsController {
  constructor(private readonly goals: SavingsGoalsService) {}
  @Get() list(@UserId() userId: string) { return this.goals.list(userId); }
  @Post() create(@UserId() userId: string, @ZodBody(savingsGoalSchema) body: SavingsGoalInput) { return this.goals.create(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateSavingsGoalSchema) body: z.infer<typeof updateSavingsGoalSchema>) { return this.goals.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.goals.remove(userId, id); }
  @Get(':id/contributions') contributions(@UserId() userId: string, @Id() id: string) { return this.goals.contributions(userId, id); }
  @Post(':id/contributions') @HttpCode(204) contribute(@UserId() userId: string, @Id() id: string, @ZodBody(contributionSchema) body: z.infer<typeof contributionSchema>, @IdempotencyKey() key: string | null) { return this.goals.contribute(userId, id, body, key); }
}
@Module({ controllers: [SavingsGoalsController], providers: [SavingsGoalsService], exports: [SavingsGoalsService] })
export class SavingsGoalsModule {}

import { Controller, Delete, Get, HttpCode, Injectable, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { incomeSourceSchema, receiveIncomeSchema, updateIncomeSourceSchema, type IncomeSourceDto, type IncomeSourceInput } from '@finora/contracts';
import { addDays, occurrences } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, invalidField, notFound } from '../../common/errors.js';
import { Id, IdempotencyKey, UserId, ZodBody } from '../../common/http.js';
import { LedgerService } from '../../core/ledger.service.js';
import { lockOwned, PrismaService } from '../../core/prisma.service.js';
import { assertNotFuture, UserContextService } from '../../core/user-context.service.js';
import { amountOf, dateOrNull, defined, isoOrNull, toDate, toIso } from '../../core/values.js';
import type { IncomeSource } from '../../generated/prisma/client.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { TransactionsService } from '../transactions/transactions.service.js';

const scheduleOf = (s: IncomeSource) => ({ frequency: s.frequency, intervalDays: s.intervalDays, startDate: toIso(s.startDate), endDate: isoOrNull(s.endDate) });

@Injectable()
export class IncomeService {
  constructor(
    private readonly prisma: PrismaService, private readonly contexts: UserContextService, private readonly ledger: LedgerService, private readonly transactions: TransactionsService,
  ) {}

  async list(userId: string): Promise<IncomeSourceDto[]> {
    const { today } = await this.contexts.get(userId);
    const sources = await this.prisma.incomeSource.findMany({
      where: { userId }, orderBy: { createdAt: 'asc' }, include: { transactions: { where: { voidedAt: null }, select: { incomeOccurrenceDate: true } } },
    });
    return sources.map((s) => {
      const received = new Set(s.transactions.map((t) => isoOrNull(t.incomeOccurrenceDate)));
      return {
        id: s.id, name: s.name, amount: amountOf(s.amount), ...scheduleOf(s), isConfirmed: s.isConfirmed, reliabilityPercent: s.reliabilityPercent, isActive: s.isActive,
        nextDate: s.isActive ? occurrences(scheduleOf(s), toIso(s.effectiveFrom), addDays(today, 366)).find((date) => !received.has(date)) ?? null : null,
      };
    });
  }
  async create(userId: string, input: IncomeSourceInput): Promise<{ id: string }> {
    const { today } = await this.contexts.get(userId);
    const { id } = await this.prisma.incomeSource.create({ data: { ...input, intervalDays: input.intervalDays ?? null, userId, startDate: toDate(input.startDate), endDate: dateOrNull(input.endDate), effectiveFrom: toDate(today) } });
    return { id };
  }
  async update(userId: string, id: string, input: z.infer<typeof updateIncomeSourceSchema>): Promise<void> {
    const { today } = await this.contexts.get(userId);
    const { startDate, endDate, ...rest } = input;
    // A new schedule applies from today; it must not invent missed paydays in the past.
    const reschedules = Boolean(startDate || input.frequency || input.intervalDays || input.isActive);
    const { count } = await this.prisma.incomeSource.updateMany({
      where: { id, userId },
      data: { ...defined(rest), ...(startDate ? { startDate: toDate(startDate) } : {}), ...(endDate !== undefined ? { endDate: dateOrNull(endDate) } : {}), ...(reschedules ? { effectiveFrom: toDate(today) } : {}) },
    });
    if (count === 0) throw notFound('Income source');
  }
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.incomeSource.deleteMany({ where: { id, userId } });
    if (count === 0) throw notFound('Income source');
  }
  async receive(userId: string, id: string, input: z.infer<typeof receiveIncomeSchema>, key: string | null) {
    assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    const transactionId = await this.ledger.once(userId, key, async (tx) => {
      await lockOwned(tx, 'IncomeSource', id, userId);
      const source = await tx.incomeSource.findUniqueOrThrow({ where: { id } });
      const occurrenceDate = toDate(input.occurrenceDate);
      if (occurrences(scheduleOf(source), input.occurrenceDate, input.occurrenceDate).length === 0) throw invalidField('occurrenceDate', 'invalid');
      if (await tx.transaction.count({ where: { incomeSourceId: id, incomeOccurrenceDate: occurrenceDate, voidedAt: null } })) throw new AppError('ALREADY_RECEIVED');
      const category = await tx.transactionCategory.findFirst({ where: { userId, kind: 'INCOME', archivedAt: null }, orderBy: { createdAt: 'asc' } });
      if (!category) throw notFound('Income category');
      return this.transactions.recordEntry(tx, userId, key, {
        type: 'INCOME', amount: input.amount, accountId: input.accountId, categoryId: category.id, date: input.date, description: source.name,
        links: { incomeSourceId: id, incomeOccurrenceDate: occurrenceDate },
      });
    });
    return this.transactions.get(userId, transactionId);
  }
}

@ApiTags('income')
@Controller('income')
export class IncomeController {
  constructor(private readonly income: IncomeService) {}
  @Get() list(@UserId() userId: string) { return this.income.list(userId); }
  @Post() create(@UserId() userId: string, @ZodBody(incomeSourceSchema) body: IncomeSourceInput) { return this.income.create(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateIncomeSourceSchema) body: z.infer<typeof updateIncomeSourceSchema>) { return this.income.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.income.remove(userId, id); }
  @Post(':id/receive') receive(@UserId() userId: string, @Id() id: string, @ZodBody(receiveIncomeSchema) body: z.infer<typeof receiveIncomeSchema>, @IdempotencyKey() key: string | null) { return this.income.receive(userId, id, body, key); }
}
@Module({ imports: [TransactionsModule], controllers: [IncomeController], providers: [IncomeService] })
export class IncomeModule {}

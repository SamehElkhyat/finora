import { Injectable } from '@nestjs/common';
import type { ObligationDto, ObligationInput, obligationQuerySchema, payObligationSchema, RecurringExpenseDto, RecurringExpenseInput, updateObligationSchema, updateRecurringExpenseSchema } from '@finora/contracts';
import { addDays, monthOf, money, occurrences, startOfMonth } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors.js';
import { AuditService } from '../../core/audit.service.js';
import { LedgerService, sumAmounts } from '../../core/ledger.service.js';
import { obligationInclude, toCategoryDto, toObligationDto } from '../../core/mappers.js';
import { ObligationScheduler } from '../../core/obligation-scheduler.service.js';
import { lockOwned, PrismaService, type Tx } from '../../core/prisma.service.js';
import { assertNotFuture, UserContextService } from '../../core/user-context.service.js';
import { amountOf, dateOrNull, defined, isoOrNull, toDate, toIso } from '../../core/values.js';
import { TransactionsService } from '../transactions/transactions.service.js';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService, private readonly contexts: UserContextService, private readonly ledger: LedgerService,
    private readonly scheduler: ObligationScheduler, private readonly transactions: TransactionsService, private readonly audit: AuditService,
  ) {}

  private async assertCategory(tx: Tx, userId: string, id: string) {
    if (!(await tx.transactionCategory.count({ where: { id, userId, kind: 'EXPENSE' } }))) throw notFound('Category');
  }

  // ── Recurring expenses ────────────────────────────────────────────────────
  async listRecurring(userId: string): Promise<RecurringExpenseDto[]> {
    const { today, currency } = await this.contexts.get(userId);
    await this.scheduler.materialise(userId, today);
    const [rules, spending] = await Promise.all([
      this.prisma.recurringExpense.findMany({
        where: { userId }, orderBy: [{ isActive: 'desc' }, { priority: 'asc' }, { createdAt: 'asc' }],
        include: { category: true, obligations: { where: { status: 'PENDING' }, orderBy: { dueDate: 'asc' }, take: 1 } },
      }),
      this.ledger.envelopeSpending(userId, currency, startOfMonth(monthOf(today)), today),
    ]);
    return rules.map((r) => {
      const schedule = { frequency: r.frequency, intervalDays: r.intervalDays, startDate: toIso(r.startDate), endDate: isoOrNull(r.endDate) };
      const isEnvelope = r.tracking === 'ENVELOPE';
      return {
        id: r.id, name: r.name, amount: amountOf(r.amount), ...schedule, category: toCategoryDto(r.category), isEssential: r.isEssential, priority: r.priority, tracking: r.tracking, isActive: r.isActive, notes: r.notes,
        nextDate: !r.isActive || isEnvelope ? null : isoOrNull(r.obligations[0]?.dueDate ?? null) ?? occurrences(schedule, addDays(today, 1), addDays(today, 400))[0] ?? null,
        spentThisMonth: isEnvelope ? sumAmounts(spending.filter((s) => s.categoryId === r.categoryId).map((s) => s.amount)) : null,
      };
    });
  }
  async createRecurring(userId: string, input: RecurringExpenseInput): Promise<{ id: string }> {
    const { today } = await this.contexts.get(userId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertCategory(tx, userId, input.categoryId);
      const { id } = await tx.recurringExpense.create({
        data: { ...input, intervalDays: input.intervalDays ?? null, notes: input.notes ?? null, userId, startDate: toDate(input.startDate), endDate: dateOrNull(input.endDate), effectiveFrom: toDate(today) },
      });
      await this.scheduler.materialise(userId, today, tx);
      return { id };
    });
  }
  async updateRecurring(userId: string, id: string, input: z.infer<typeof updateRecurringExpenseSchema>): Promise<void> {
    const { today } = await this.contexts.get(userId);
    const { startDate, endDate, ...rest } = input;
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.recurringExpense.findFirst({ where: { id, userId } });
      if (!current) throw notFound('Recurring expense');
      if (input.categoryId) await this.assertCategory(tx, userId, input.categoryId);
      const reschedules = (startDate !== undefined && startDate !== toIso(current.startDate)) || (input.frequency !== undefined && input.frequency !== current.frequency)
        || (input.intervalDays !== undefined && input.intervalDays !== current.intervalDays) || (input.tracking !== undefined && input.tracking !== current.tracking) || (input.isActive === true && !current.isActive);
      await tx.recurringExpense.update({
        where: { id }, data: { ...defined(rest), ...(startDate ? { startDate: toDate(startDate) } : {}), ...(endDate !== undefined ? { endDate: dateOrNull(endDate) } : {}), ...(reschedules ? { effectiveFrom: toDate(today) } : {}) },
      });
      await this.scheduler.reschedule(userId, id, today, tx);
    });
  }
  /** Paid and past obligations stay; only untouched future ones disappear with the rule. */
  async removeRecurring(userId: string, id: string): Promise<void> {
    const { today } = await this.contexts.get(userId);
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.recurringExpense.count({ where: { id, userId } }))) throw notFound('Recurring expense');
      await tx.financialObligation.deleteMany({ where: { recurringExpenseId: id, status: 'PENDING', dueDate: { gte: toDate(today) }, payments: { none: { voidedAt: null } } } });
      await tx.recurringExpense.delete({ where: { id } });
    });
  }

  // ── Obligations ───────────────────────────────────────────────────────────
  async listObligations(userId: string, query: z.infer<typeof obligationQuerySchema>): Promise<ObligationDto[]> {
    const { today } = await this.contexts.get(userId);
    await this.scheduler.materialise(userId, today);
    const rows = await this.prisma.financialObligation.findMany({
      where: { userId, ...(query.status ? { status: query.status } : {}), ...(query.from || query.to ? { dueDate: { ...(query.from ? { gte: toDate(query.from) } : {}), ...(query.to ? { lte: toDate(query.to) } : {}) } } : {}) },
      include: obligationInclude, orderBy: [{ dueDate: query.status === 'PAID' ? 'desc' : 'asc' }, { priority: 'asc' }], take: 200,
    });
    return rows.map((row) => toObligationDto(row, today));
  }
  async createObligation(userId: string, input: ObligationInput): Promise<{ id: string }> {
    await this.assertCategory(this.prisma, userId, input.categoryId);
    const { id } = await this.prisma.financialObligation.create({ data: { ...input, notes: input.notes ?? null, userId, dueDate: toDate(input.dueDate) } });
    return { id };
  }
  async updateObligation(userId: string, id: string, input: z.infer<typeof updateObligationSchema>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'FinancialObligation', id, userId);
      const row = await tx.financialObligation.findUniqueOrThrow({ where: { id } });
      if (row.status !== 'PENDING') throw new AppError('ALREADY_SETTLED');
      // The due date identifies an occurrence of a rule; moving it would make the scheduler recreate the original.
      if (row.recurringExpenseId && input.dueDate && input.dueDate !== toIso(row.dueDate)) throw new AppError('CONFLICT', 'Change the schedule of the recurring expense instead');
      if (input.categoryId) await this.assertCategory(tx, userId, input.categoryId);
      const { dueDate, ...rest } = input;
      await tx.financialObligation.update({ where: { id }, data: { ...defined(rest), ...(dueDate ? { dueDate: toDate(dueDate) } : {}) } });
    });
  }
  async pay(userId: string, id: string, input: z.infer<typeof payObligationSchema>, key: string | null) {
    assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    const transactionId = await this.ledger.once(userId, key, async (tx) => {
      await lockOwned(tx, 'FinancialObligation', id, userId);
      const row = await tx.financialObligation.findUniqueOrThrow({ where: { id }, include: { payments: { where: { voidedAt: null } } } });
      if (row.status !== 'PENDING') throw new AppError('ALREADY_SETTLED');
      const paid = row.payments.reduce((total, p) => total.plus(amountOf(p.amount)), money(input.amount));
      const paymentId = await this.transactions.recordEntry(tx, userId, key, {
        type: 'EXPENSE', amount: input.amount, accountId: input.accountId, categoryId: row.categoryId, date: input.date, description: row.name, links: { obligationId: id },
      });
      // The obligation knows better than its category whether this payment was essential.
      await tx.transaction.update({ where: { id: paymentId }, data: { isEssential: row.isEssential } });
      if (input.settles || paid.gte(amountOf(row.amount))) await tx.financialObligation.update({ where: { id }, data: { status: 'PAID' } });
      await this.audit.log(userId, 'obligation.paid', 'FinancialObligation', id, tx);
      return paymentId;
    });
    return this.transactions.get(userId, transactionId);
  }
  async setSkipped(userId: string, id: string, skipped: boolean): Promise<void> {
    const { count } = await this.prisma.financialObligation.updateMany({ where: { id, userId, status: skipped ? 'PENDING' : 'SKIPPED' }, data: { status: skipped ? 'SKIPPED' : 'PENDING' } });
    if (count === 0) throw (await this.prisma.financialObligation.count({ where: { id, userId } })) ? new AppError('ALREADY_SETTLED') : notFound('Obligation');
  }
  async removeObligation(userId: string, id: string): Promise<void> {
    const row = await this.prisma.financialObligation.findFirst({ where: { id, userId }, include: { payments: { where: { voidedAt: null } } } });
    if (!row) throw notFound('Obligation');
    if (row.recurringExpenseId) throw new AppError('CONFLICT', 'Skip this occurrence or change the recurring expense');
    if (row.payments.length) throw new AppError('ALREADY_SETTLED');
    await this.prisma.financialObligation.delete({ where: { id } });
  }
}

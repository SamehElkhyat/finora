import { Injectable } from '@nestjs/common';
import type { CreateTransactionInput, Paginated, TransactionDto, TransactionQuery, updateTransactionSchema } from '@finora/contracts';
import { money } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors.js';
import { AuditService } from '../../core/audit.service.js';
import { LedgerService } from '../../core/ledger.service.js';
import { toTransactionDto, transactionInclude } from '../../core/mappers.js';
import { lockOwned, PrismaService, type Tx } from '../../core/prisma.service.js';
import { assertNotFuture, UserContextService } from '../../core/user-context.service.js';
import { amountOf, defined, toDate } from '../../core/values.js';
import type { Prisma } from '../../generated/prisma/client.js';

export interface EntryInput {
  type: 'INCOME' | 'EXPENSE'; amount: string; accountId: string; categoryId: string; date: string; description: string; notes?: string | null;
  links?: Pick<Prisma.TransactionUncheckedCreateInput, 'incomeSourceId' | 'incomeOccurrenceDate' | 'obligationId'>;
}

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly contexts: UserContextService, private readonly audit: AuditService,
  ) {}

  async list(userId: string, query: TransactionQuery): Promise<Paginated<TransactionDto>> {
    const contains = query.search ? { contains: query.search, mode: 'insensitive' as const } : undefined;
    const and: Prisma.TransactionWhereInput[] = [];
    if (query.accountId) and.push({ OR: [{ accountId: query.accountId }, { toAccountId: query.accountId }] });
    if (contains) and.push({ OR: [{ description: contains }, { notes: contains }, { category: { name: contains } }] });
    const where: Prisma.TransactionWhereInput = {
      userId, voidedAt: null, AND: and,
      ...(query.type ? { type: query.type } : {}), ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.from || query.to ? { date: { ...(query.from ? { gte: toDate(query.from) } : {}), ...(query.to ? { lte: toDate(query.to) } : {}) } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where, include: transactionInclude, skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        orderBy: [query.sort === 'amount' ? { amount: query.order } : { date: query.order }, { createdAt: query.order }, { id: 'asc' }],
      }),
    ]);
    return { items: rows.map(toTransactionDto), total, page: query.page, pageSize: query.pageSize };
  }
  async get(userId: string, id: string): Promise<TransactionDto> {
    const row = await this.prisma.transaction.findFirst({ where: { id, userId, voidedAt: null }, include: transactionInclude });
    if (!row) throw notFound('Transaction');
    return toTransactionDto(row);
  }

  private async ownAccount(tx: Tx, userId: string, id: string) {
    const account = await tx.financialAccount.findFirst({ where: { id, userId, archivedAt: null } });
    if (!account) throw notFound('Account');
    return account;
  }
  private async ownCategory(tx: Tx, userId: string, id: string, kind: 'INCOME' | 'EXPENSE') {
    const category = await tx.transactionCategory.findFirst({ where: { id, userId, kind } });
    if (!category) throw notFound('Category');
    return category;
  }

  /** Writes one income or expense inside the caller's database transaction. */
  async recordEntry(tx: Tx, userId: string, key: string | null, entry: EntryInput): Promise<string> {
    const account = await this.ownAccount(tx, userId, entry.accountId);
    const category = await this.ownCategory(tx, userId, entry.categoryId, entry.type);
    const { id } = await tx.transaction.create({
      data: {
        userId, type: entry.type, amount: entry.amount, currency: account.currency, date: toDate(entry.date), description: entry.description, notes: entry.notes ?? null,
        accountId: account.id, categoryId: category.id, isEssential: category.isEssential, idempotencyKey: key, ...entry.links,
      },
    });
    return id;
  }

  async create(userId: string, input: CreateTransactionInput, key: string | null): Promise<TransactionDto> {
    const { today } = await this.contexts.get(userId);
    assertNotFuture(input.date, today);
    const id = await this.ledger.once(userId, key, async (tx) => {
      if (input.type === 'INCOME' || input.type === 'EXPENSE') return this.recordEntry(tx, userId, key, input);
      const account = await this.ownAccount(tx, userId, input.accountId);
      let toAccountId: string | null = null;
      if (input.type === 'TRANSFER') {
        if (input.toAccountId === input.accountId) throw new AppError('SAME_ACCOUNT');
        const target = await this.ownAccount(tx, userId, input.toAccountId);
        // There is no trustworthy exchange rate to apply, so money cannot cross currencies here.
        if (target.currency !== account.currency) throw new AppError('CURRENCY_MISMATCH');
        toAccountId = target.id;
      }
      const row = await tx.transaction.create({
        data: { userId, type: input.type, amount: input.amount, currency: account.currency, date: toDate(input.date), description: input.description, notes: input.notes ?? null, accountId: account.id, toAccountId, idempotencyKey: key },
      });
      return row.id;
    });
    return this.get(userId, id);
  }

  async update(userId: string, id: string, input: z.infer<typeof updateTransactionSchema>): Promise<TransactionDto> {
    if (input.date) assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'Transaction', id, userId);
      const row = await tx.transaction.findFirst({ where: { id, voidedAt: null }, include: transactionInclude });
      if (!row) throw notFound('Transaction');
      const isLinked = row.obligationId || row.incomeSourceId || row.purchase || row.type === 'REFUND' || row.refunds.length > 0;
      // Settled bills, purchases and refunds depend on this amount; undo them instead of editing around them.
      if (isLinked && (input.amount || input.categoryId)) throw new AppError('LINKED_TRANSACTION');
      if (input.categoryId && row.type !== 'INCOME' && row.type !== 'EXPENSE') throw new AppError('LINKED_TRANSACTION', 'This type of transaction has no category');
      if (input.amount && row.type === 'ADJUSTMENT') throw new AppError('LINKED_TRANSACTION', 'Record a new adjustment instead');
      const category = input.categoryId ? await this.ownCategory(tx, userId, input.categoryId, row.type as 'INCOME' | 'EXPENSE') : null;
      const { date, ...rest } = input;
      await tx.transaction.update({ where: { id }, data: { ...defined(rest), ...(date ? { date: toDate(date) } : {}), ...(category ? { isEssential: category.isEssential } : {}) } });
      await this.audit.log(userId, 'transaction.updated', 'Transaction', id, tx);
    });
    return this.get(userId, id);
  }

  async refund(userId: string, id: string, input: { amount: string; date: string; accountId?: string | undefined; notes?: string | null | undefined }, key: string | null): Promise<TransactionDto> {
    assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    const refundId = await this.ledger.once(userId, key, async (tx) => {
      await lockOwned(tx, 'Transaction', id, userId);
      const original = await tx.transaction.findFirst({ where: { id, voidedAt: null }, include: { refunds: { where: { voidedAt: null } } } });
      if (!original) throw notFound('Transaction');
      if (original.type !== 'EXPENSE') throw new AppError('NOT_REFUNDABLE');
      const refunded = original.refunds.reduce((total, r) => total.plus(amountOf(r.amount)), money(input.amount));
      if (refunded.gt(amountOf(original.amount))) throw new AppError('REFUND_EXCEEDS_ORIGINAL');
      const account = await this.ownAccount(tx, userId, input.accountId ?? original.accountId);
      if (account.currency !== original.currency) throw new AppError('CURRENCY_MISMATCH');
      const row = await tx.transaction.create({
        data: {
          userId, type: 'REFUND', amount: input.amount, currency: original.currency, date: toDate(input.date), description: original.description, notes: input.notes ?? null,
          accountId: account.id, categoryId: original.categoryId, isEssential: original.isEssential, originalTransactionId: id, idempotencyKey: key,
        },
      });
      return row.id;
    });
    return this.get(userId, refundId);
  }

  /** Takes a transaction out of every total while keeping the row, and reopens whatever it settled. */
  async void(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'Transaction', id, userId);
      const row = await tx.transaction.findFirst({ where: { id, voidedAt: null }, include: { purchase: true, refunds: { where: { voidedAt: null } } } });
      if (!row) throw notFound('Transaction');
      if (row.refunds.length > 0) throw new AppError('LINKED_TRANSACTION', 'Remove its refunds first');
      await tx.transaction.update({ where: { id }, data: { voidedAt: new Date() } });
      if (row.obligationId) await tx.financialObligation.update({ where: { id: row.obligationId }, data: { status: 'PENDING' } });
      if (row.purchase) {
        await tx.purchaseRecord.delete({ where: { id: row.purchase.id } });
        if (row.purchase.wishlistItemId) {
          await tx.wishlistItem.update({ where: { id: row.purchase.wishlistItemId }, data: { status: 'ACTIVE' } });
          await tx.savingsGoal.updateMany({ where: { wishlistItemId: row.purchase.wishlistItemId }, data: { status: 'ACTIVE' } });
        }
      }
      await this.audit.log(userId, 'transaction.voided', 'Transaction', id, tx);
    });
  }
}

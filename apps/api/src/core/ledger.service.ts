import { Injectable } from '@nestjs/common';
import { endOfMonth, money, startOfMonth, sumMoney, toAmount, type MonthKey } from '@finora/financial-domain';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from './prisma.service.js';
import { toDate } from './values.js';

export interface MonthTotals { income: string; expenses: string; essential: string; discretionary: string }

/** Read side of the ledger. Every figure is derived from transactions, so any past date can be reproduced. */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async balances(userId: string, asOf?: string, tx: Tx = this.prisma): Promise<Map<string, string>> {
    const until = asOf ? Prisma.sql`AND t."date" <= ${toDate(asOf)}::date` : Prisma.empty;
    const rows = await tx.$queryRaw<{ id: string; balance: Prisma.Decimal }[]>`
      SELECT a."id", a."openingBalance" + COALESCE(SUM(
        CASE
          WHEN t."type" = 'TRANSFER' AND t."toAccountId" = a."id" THEN t."amount"
          WHEN t."type" IN ('EXPENSE', 'TRANSFER') THEN -t."amount"
          ELSE t."amount"
        END), 0) AS balance
      FROM "FinancialAccount" a
      LEFT JOIN "Transaction" t ON (t."accountId" = a."id" OR t."toAccountId" = a."id") AND t."voidedAt" IS NULL ${until}
      WHERE a."userId" = ${userId}::uuid
      GROUP BY a."id"`;
    return new Map(rows.map((row) => [row.id, toAmount(row.balance.toString())]));
  }

  /** Income and spending by month. Refunds reduce spending; transfers and adjustments are neither. */
  async monthTotals(userId: string, currency: string, from: MonthKey, to: MonthKey): Promise<Map<MonthKey, MonthTotals>> {
    const rows = await this.prisma.$queryRaw<{ month: string; income: Prisma.Decimal; expenses: Prisma.Decimal; essential: Prisma.Decimal }[]>`
      SELECT to_char("date", 'YYYY-MM') AS month,
        COALESCE(SUM("amount") FILTER (WHERE "type" = 'INCOME'), 0) AS income,
        COALESCE(SUM(CASE "type" WHEN 'EXPENSE' THEN "amount" WHEN 'REFUND' THEN -"amount" ELSE 0 END), 0) AS expenses,
        COALESCE(SUM(CASE "type" WHEN 'EXPENSE' THEN "amount" WHEN 'REFUND' THEN -"amount" ELSE 0 END) FILTER (WHERE "isEssential"), 0) AS essential
      FROM "Transaction"
      WHERE "userId" = ${userId}::uuid AND "currency" = ${currency} AND "voidedAt" IS NULL
        AND "date" BETWEEN ${toDate(startOfMonth(from))}::date AND ${toDate(endOfMonth(to))}::date
      GROUP BY 1`;
    return new Map(rows.map((row) => {
      const expenses = money(row.expenses.toString());
      const essential = money(row.essential.toString());
      return [row.month, { income: toAmount(row.income.toString()), expenses: toAmount(expenses), essential: toAmount(essential), discretionary: toAmount(expenses.minus(essential)) }];
    }));
  }

  /** Net spending per category and month. */
  async spendingByCategory(userId: string, currency: string, from: string, to: string): Promise<{ month: MonthKey; categoryId: string; isEssential: boolean; amount: string }[]> {
    const rows = await this.prisma.$queryRaw<{ month: string; categoryId: string; isEssential: boolean; amount: Prisma.Decimal }[]>`
      SELECT to_char("date", 'YYYY-MM') AS month, "categoryId", "isEssential",
        SUM(CASE "type" WHEN 'EXPENSE' THEN "amount" ELSE -"amount" END) AS amount
      FROM "Transaction"
      WHERE "userId" = ${userId}::uuid AND "currency" = ${currency} AND "voidedAt" IS NULL AND "type" IN ('EXPENSE', 'REFUND') AND "categoryId" IS NOT NULL
        AND "date" BETWEEN ${toDate(from)}::date AND ${toDate(to)}::date
      GROUP BY 1, 2, 3`;
    return rows.map((row) => ({ ...row, amount: toAmount(row.amount.toString()) }));
  }

  /** Spending that uses up an envelope: excludes bill payments and wishlist purchases, which are tracked on their own. */
  async envelopeSpending(userId: string, currency: string, from: string, to: string): Promise<{ categoryId: string; date: Date; amount: string }[]> {
    const rows = await this.prisma.$queryRaw<{ categoryId: string; date: Date; amount: Prisma.Decimal }[]>`
      SELECT t."categoryId", t."date", SUM(CASE t."type" WHEN 'EXPENSE' THEN t."amount" ELSE -t."amount" END) AS amount
      FROM "Transaction" t
      LEFT JOIN "Transaction" o ON o."id" = t."originalTransactionId"
      WHERE t."userId" = ${userId}::uuid AND t."currency" = ${currency} AND t."voidedAt" IS NULL AND t."type" IN ('EXPENSE', 'REFUND') AND t."categoryId" IS NOT NULL
        AND t."date" BETWEEN ${toDate(from)}::date AND ${toDate(to)}::date
        AND COALESCE(o."obligationId", t."obligationId") IS NULL
        AND NOT EXISTS (SELECT 1 FROM "PurchaseRecord" p WHERE p."transactionId" = COALESCE(o."id", t."id"))
      GROUP BY 1, 2`;
    return rows.map((row) => ({ ...row, amount: toAmount(row.amount.toString()) }));
  }

  /** Runs a write once per idempotency key and returns the id of the transaction it created. */
  async once(userId: string, key: string | null, write: (tx: Tx) => Promise<string>): Promise<string> {
    const previous = async () => (key ? (await this.prisma.transaction.findFirst({ where: { userId, idempotencyKey: key }, select: { id: true } }))?.id : undefined);
    const existing = await previous();
    if (existing) return existing;
    try {
      return await this.prisma.$transaction(write);
    } catch (error) {
      const winner = await previous();
      // A concurrent duplicate either hit the unique key or found the record already settled.
      if (winner) return winner;
      throw error;
    }
  }
}
export const sumAmounts = (values: string[]): string => toAmount(sumMoney(values));

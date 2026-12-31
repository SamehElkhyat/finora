import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../common/config.js';
import { notFound } from '../common/errors.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
type Lockable = 'FinancialObligation' | 'Transaction' | 'SavingsGoal' | 'WishlistItem' | 'IncomeSource' | 'User';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.env.DATABASE_URL }) });
  }
  async onModuleDestroy() { await this.$disconnect(); }
}

/** Serialises concurrent changes to one record. Fails when the record is missing or someone else's. */
export async function lockOwned(tx: Tx, table: Lockable, id: string, userId: string): Promise<void> {
  const owner = Prisma.raw(table === 'User' ? '"id"' : '"userId"');
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}::uuid AND ${owner} = ${userId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound(table);
}
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
export const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

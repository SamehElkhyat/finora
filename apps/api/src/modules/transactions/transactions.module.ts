import { Controller, Delete, Get, HttpCode, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createTransactionSchema, refundSchema, transactionQuerySchema, updateTransactionSchema, type CreateTransactionInput, type TransactionQuery } from '@finora/contracts';
import type { z } from 'zod';
import { Id, IdempotencyKey, UserId, ZodBody, ZodQuery } from '../../common/http.js';
import { TransactionsService } from './transactions.service.js';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}
  @Get() list(@UserId() userId: string, @ZodQuery(transactionQuerySchema) query: TransactionQuery) { return this.transactions.list(userId, query); }
  @Get(':id') get(@UserId() userId: string, @Id() id: string) { return this.transactions.get(userId, id); }
  @Post() create(@UserId() userId: string, @ZodBody(createTransactionSchema) body: CreateTransactionInput, @IdempotencyKey() key: string | null) { return this.transactions.create(userId, body, key); }
  @Post(':id/refund') refund(@UserId() userId: string, @Id() id: string, @ZodBody(refundSchema) body: z.infer<typeof refundSchema>, @IdempotencyKey() key: string | null) { return this.transactions.refund(userId, id, body, key); }
  @Patch(':id') update(@UserId() userId: string, @Id() id: string, @ZodBody(updateTransactionSchema) body: z.infer<typeof updateTransactionSchema>) { return this.transactions.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.transactions.void(userId, id); }
}
@Module({ controllers: [TransactionsController], providers: [TransactionsService], exports: [TransactionsService] })
export class TransactionsModule {}

import { Controller, Delete, Get, HttpCode, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  obligationQuerySchema, obligationSchema, payObligationSchema, recurringExpenseSchema, updateObligationSchema, updateRecurringExpenseSchema, type ObligationInput, type RecurringExpenseInput,
} from '@finora/contracts';
import type { z } from 'zod';
import { Id, IdempotencyKey, UserId, ZodBody, ZodQuery } from '../../common/http.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('recurring-expenses')
@Controller('recurring-expenses')
export class RecurringExpensesController {
  constructor(private readonly expenses: ExpensesService) {}
  @Get() list(@UserId() userId: string) { return this.expenses.listRecurring(userId); }
  @Post() create(@UserId() userId: string, @ZodBody(recurringExpenseSchema) body: RecurringExpenseInput) { return this.expenses.createRecurring(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateRecurringExpenseSchema) body: z.infer<typeof updateRecurringExpenseSchema>) { return this.expenses.updateRecurring(userId, id, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.expenses.removeRecurring(userId, id); }
}
@ApiTags('obligations')
@Controller('obligations')
export class ObligationsController {
  constructor(private readonly expenses: ExpensesService) {}
  @Get() list(@UserId() userId: string, @ZodQuery(obligationQuerySchema) query: z.infer<typeof obligationQuerySchema>) { return this.expenses.listObligations(userId, query); }
  @Post() create(@UserId() userId: string, @ZodBody(obligationSchema) body: ObligationInput) { return this.expenses.createObligation(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateObligationSchema) body: z.infer<typeof updateObligationSchema>) { return this.expenses.updateObligation(userId, id, body); }
  @Post(':id/pay') pay(@UserId() userId: string, @Id() id: string, @ZodBody(payObligationSchema) body: z.infer<typeof payObligationSchema>, @IdempotencyKey() key: string | null) { return this.expenses.pay(userId, id, body, key); }
  @Post(':id/skip') @HttpCode(204) skip(@UserId() userId: string, @Id() id: string) { return this.expenses.setSkipped(userId, id, true); }
  @Post(':id/reopen') @HttpCode(204) reopen(@UserId() userId: string, @Id() id: string) { return this.expenses.setSkipped(userId, id, false); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.expenses.removeObligation(userId, id); }
}
@Module({ imports: [TransactionsModule], controllers: [RecurringExpensesController, ObligationsController], providers: [ExpensesService] })
export class ExpensesModule {}

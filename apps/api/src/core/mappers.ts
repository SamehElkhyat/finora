import type { CategoryDto, ObligationDto, TransactionDto } from '@finora/contracts';
import type { Prisma, TransactionCategory } from '../generated/prisma/client.js';
import { sumAmounts } from './ledger.service.js';
import { amountOf, toIso } from './values.js';

export const toCategoryDto = (c: TransactionCategory): CategoryDto => ({ id: c.id, key: c.key, name: c.name, kind: c.kind, isEssential: c.isEssential, isDebt: c.isDebt });

export const transactionInclude = {
  account: { select: { id: true, name: true } }, toAccount: { select: { id: true, name: true } }, category: true,
  refunds: { where: { voidedAt: null }, select: { amount: true } }, purchase: { select: { id: true } },
} satisfies Prisma.TransactionInclude;
export const toTransactionDto = (t: Prisma.TransactionGetPayload<{ include: typeof transactionInclude }>): TransactionDto => ({
  id: t.id, type: t.type, amount: amountOf(t.amount), currency: t.currency, date: toIso(t.date), description: t.description, notes: t.notes,
  account: t.account, toAccount: t.toAccount, category: t.category ? toCategoryDto(t.category) : null,
  refundedAmount: sumAmounts(t.refunds.map((r) => amountOf(r.amount))), originalTransactionId: t.originalTransactionId,
  source: t.purchase ? 'PURCHASE' : t.obligationId ? 'OBLIGATION' : t.incomeSourceId ? 'INCOME' : 'MANUAL',
});

export const obligationInclude = { category: true, payments: { where: { voidedAt: null }, select: { amount: true } } } satisfies Prisma.FinancialObligationInclude;
export const toObligationDto = (o: Prisma.FinancialObligationGetPayload<{ include: typeof obligationInclude }>, today: string): ObligationDto => ({
  id: o.id, name: o.name, amount: amountOf(o.amount), paidAmount: sumAmounts(o.payments.map((p) => amountOf(p.amount))), dueDate: toIso(o.dueDate), status: o.status,
  isOverdue: o.status === 'PENDING' && toIso(o.dueDate) < today, isEssential: o.isEssential, priority: o.priority, category: toCategoryDto(o.category),
  recurringExpenseId: o.recurringExpenseId, notes: o.notes,
});

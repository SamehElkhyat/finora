import { Injectable } from '@nestjs/common';
import { addDays, occurrences } from '@finora/financial-domain';
import { PrismaService, type Tx } from './prisma.service.js';
import { isoOrNull, toDate, toIso } from './values.js';

/** How far ahead bills become concrete records. Later ones are projected by the engine. */
const LOOKAHEAD_DAYS = 45;

@Injectable()
export class ObligationScheduler {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates missing obligations for active bills. Safe to repeat: (rule, due date) is unique. */
  async materialise(userId: string, today: string, tx: Tx = this.prisma): Promise<void> {
    const until = addDays(today, LOOKAHEAD_DAYS);
    const rules = await tx.recurringExpense.findMany({
      where: { userId, isActive: true, tracking: 'BILL', startDate: { lte: toDate(until) } },
      include: { obligations: { select: { dueDate: true } } },
    });
    const missing = rules.flatMap((rule) => {
      const existing = new Set(rule.obligations.map((o) => toIso(o.dueDate)));
      const schedule = { frequency: rule.frequency, intervalDays: rule.intervalDays, startDate: toIso(rule.startDate), endDate: isoOrNull(rule.endDate) };
      return occurrences(schedule, toIso(rule.effectiveFrom), until).filter((date) => !existing.has(date)).map((date) => ({
        userId, recurringExpenseId: rule.id, categoryId: rule.categoryId, name: rule.name, amount: rule.amount, dueDate: toDate(date),
        isEssential: rule.isEssential, priority: rule.priority,
      }));
    });
    if (missing.length) await tx.financialObligation.createMany({ data: missing, skipDuplicates: true });
  }

  /** After a rule changes, replaces its untouched future bills. Past, paid and skipped ones stay as they were. */
  async reschedule(userId: string, ruleId: string, today: string, tx: Tx): Promise<void> {
    await tx.financialObligation.deleteMany({
      where: { userId, recurringExpenseId: ruleId, status: 'PENDING', dueDate: { gte: toDate(today) }, payments: { none: { voidedAt: null } } },
    });
    await this.materialise(userId, today, tx);
  }
}

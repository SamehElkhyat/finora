import { Controller, Get, HttpCode, Injectable, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { onboardingSchema, updateProfileSchema, type OnboardingInput, type ProfileDto } from '@finora/contracts';
import { monthOf } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, invalidField } from '../../common/errors.js';
import { UserId, ZodBody } from '../../common/http.js';
import { AuditService } from '../../core/audit.service.js';
import { ObligationScheduler } from '../../core/obligation-scheduler.service.js';
import { lockOwned, PrismaService } from '../../core/prisma.service.js';
import { UserContextService } from '../../core/user-context.service.js';
import { amountOf, dateOrNull, defined, toDate } from '../../core/values.js';

/** Suggested share of income that projections rely on, by how steady the income is. */
const RELIABILITY = { STABLE: 100, VARIABLE: 80, IRREGULAR: 50 } as const;
const ACCOUNT_NAMES = {
  en: { CASH: 'Cash', BANK: 'Bank account', SAVINGS: 'Savings', salary: 'Salary', additional: 'Additional income' },
  ar: { CASH: 'نقدي', BANK: 'حساب بنكي', SAVINGS: 'مدخرات', salary: 'الراتب', additional: 'دخل إضافي' },
} as const;

@Injectable()
export class FinancialProfileService {
  constructor(
    private readonly prisma: PrismaService, private readonly contexts: UserContextService, private readonly scheduler: ObligationScheduler, private readonly audit: AuditService,
  ) {}

  async get(userId: string): Promise<ProfileDto> {
    const { today } = await this.contexts.get(userId);
    const [profile, income, accounts, expenses, goals, budgets] = await Promise.all([
      this.prisma.financialProfile.findUniqueOrThrow({ where: { userId } }),
      this.prisma.incomeSource.count({ where: { userId, isActive: true } }), this.prisma.financialAccount.count({ where: { userId, archivedAt: null } }),
      this.prisma.recurringExpense.count({ where: { userId, isActive: true } }), this.prisma.savingsGoal.count({ where: { userId, status: { not: 'ARCHIVED' } } }),
      this.prisma.monthlyBudget.count({ where: { userId, month: monthOf(today) } }),
    ]);
    const checks = { income: income > 0, balance: accounts > 0, expenses: expenses > 0, reserve: profile.reserveValue.gt(0), goal: goals > 0, budget: budgets > 0 };
    const missing = (Object.keys(checks) as (keyof typeof checks)[]).filter((key) => !checks[key]);
    return {
      currency: profile.currency, incomeStability: profile.incomeStability, reserveMode: profile.reserveMode, reserveValue: amountOf(profile.reserveValue),
      allocationPercent: profile.allocationPercent, completeness: { missing, percent: Math.round((1 - missing.length / Object.keys(checks).length) * 100) },
    };
  }

  async update(userId: string, input: z.infer<typeof updateProfileSchema>): Promise<ProfileDto> {
    if (input.currency) {
      const { currency } = await this.contexts.get(userId);
      if (input.currency !== currency) {
        const where = { where: { userId } };
        const counts = await Promise.all([
          this.prisma.transaction.count(where), this.prisma.recurringExpense.count(where), this.prisma.financialObligation.count(where), this.prisma.incomeSource.count(where),
          this.prisma.wishlistItem.count(where), this.prisma.savingsGoal.count(where), this.prisma.monthlyBudget.count(where),
        ]);
        if (counts.some((count) => count > 0)) throw new AppError('CONFLICT', 'The currency cannot change once money records exist');
      }
    }
    await this.prisma.financialProfile.update({ where: { userId }, data: defined(input) });
    return this.get(userId);
  }

  /** Creates the starting records in one step. Every part is optional and can be added later. */
  async onboard(userId: string, input: OnboardingInput): Promise<void> {
    const { today, locale } = await this.contexts.get(userId);
    const names = ACCOUNT_NAMES[locale];
    const effectiveFrom = toDate(today);
    const future = (field: string, date: string) => { if (date < today) throw invalidField(field, 'datePast'); return toDate(date); };
    await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'User', userId, userId);
      const profile = await tx.financialProfile.findUniqueOrThrow({ where: { userId } });
      if (profile.onboardedAt) throw new AppError('ALREADY_ONBOARDED');
      const categories = new Map((await tx.transactionCategory.findMany({ where: { userId, kind: 'EXPENSE', key: { not: null } } })).map((c) => [c.key, c]));

      const accounts = ([['CASH', input.cashBalance], ['BANK', input.bankBalance], ['SAVINGS', input.savingsBalance]] as const)
        // A bank account is always created so there is somewhere to record the first transaction.
        .filter(([type, balance]) => type === 'BANK' || Number(balance) > 0)
        .map(([type, openingBalance]) => ({ userId, type, openingBalance, name: names[type], currency: input.currency, isSpendable: type !== 'SAVINGS' }));
      await tx.financialAccount.createMany({ data: accounts });

      const isConfirmed = input.incomeStability === 'STABLE';
      const reliabilityPercent = RELIABILITY[input.incomeStability];
      if (input.salary) await tx.incomeSource.create({ data: { userId, name: names.salary, amount: input.salary.amount, startDate: future('salary.nextDate', input.salary.nextDate), isConfirmed, reliabilityPercent, effectiveFrom } });
      if (input.additionalIncome) {
        await tx.incomeSource.create({
          data: { userId, name: names.additional, amount: input.additionalIncome.amount, startDate: future('additionalIncome.nextDate', input.additionalIncome.nextDate), isConfirmed: false, reliabilityPercent: Math.min(reliabilityPercent, RELIABILITY.VARIABLE), effectiveFrom },
        });
      }
      const expenses = input.expenses.map((expense, index) => {
        const category = categories.get(expense.categoryKey);
        if (!category) throw invalidField(`expenses.${index}.categoryKey`, 'invalid');
        return { userId, categoryId: category.id, name: expense.name, amount: expense.amount, tracking: expense.tracking, startDate: future(`expenses.${index}.nextDate`, expense.nextDate), isEssential: category.isEssential, effectiveFrom };
      });
      const debtCategory = categories.get('debt');
      const debts = debtCategory ? input.debts.map((debt, index) => ({
        userId, categoryId: debtCategory.id, name: debt.name, amount: debt.monthlyPayment, startDate: future(`debts.${index}.nextDate`, debt.nextDate), endDate: dateOrNull(debt.endDate), isEssential: true, priority: 1, effectiveFrom,
      })) : [];
      await tx.recurringExpense.createMany({ data: expenses });
      await tx.recurringExpense.createMany({ data: debts });
      if (input.goal) await tx.savingsGoal.create({ data: { userId, name: input.goal.name, targetAmount: input.goal.targetAmount, monthlyContribution: input.goal.monthlyContribution, currency: input.currency } });
      await tx.financialProfile.update({
        where: { userId },
        data: { currency: input.currency, incomeStability: input.incomeStability, reserveMode: input.reserveMode, reserveValue: input.reserveValue, allocationPercent: input.allocationPercent, onboardedAt: new Date() },
      });
      await this.scheduler.materialise(userId, today, tx);
      await this.audit.log(userId, 'profile.onboarded', undefined, undefined, tx);
    });
  }
}

@ApiTags('financial-profile')
@Controller('financial-profile')
export class FinancialProfileController {
  constructor(private readonly profiles: FinancialProfileService) {}
  @Get() get(@UserId() userId: string) { return this.profiles.get(userId); }
  @Patch() update(@UserId() userId: string, @ZodBody(updateProfileSchema) body: z.infer<typeof updateProfileSchema>) { return this.profiles.update(userId, body); }
  @Post('onboarding') @HttpCode(204) onboard(@UserId() userId: string, @ZodBody(onboardingSchema) body: OnboardingInput) { return this.profiles.onboard(userId, body); }
}

@Module({ controllers: [FinancialProfileController], providers: [FinancialProfileService] })
export class FinancialProfileModule {}

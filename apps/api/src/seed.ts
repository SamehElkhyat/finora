import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { addDays, addMonths, monthOf, startOfMonth, todayIn } from '@finora/financial-domain';
import { AppModule } from './app.module.js';
import { AppConfig } from './common/config.js';
import { PrismaService } from './core/prisma.service.js';
import { toDate } from './core/values.js';
import { AuthService } from './modules/auth/auth.service.js';
import { FinancialProfileService } from './modules/financial-profile/financial-profile.module.js';
import { PlanService } from './modules/purchase-planning/plan.service.js';

/** DEVELOPMENT ONLY. Creates one clearly labelled demo account based on the scenario in the product brief. */
const EMAIL = 'demo@finora.local';
const PASSWORD = 'demo-password-1';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
if (app.get(AppConfig).isProduction) throw new Error('The seed script must not run in production');
const prisma = app.get(PrismaService);
await prisma.user.deleteMany({ where: { email: EMAIL } });
await app.get(AuthService).register({ email: EMAIL, password: PASSWORD, fullName: 'Demo User (sample data)', locale: 'en' }, null);
const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });

const today = todayIn('Africa/Cairo');
const month = monthOf(today);
const next = (day: number) => { const date = addDays(startOfMonth(month), day - 1); return date >= today ? date : addDays(startOfMonth(addMonths(month, 1)), day - 1); };
await app.get(FinancialProfileService).onboard(userId, {
  currency: 'EGP', incomeStability: 'STABLE', salary: { amount: '15000', nextDate: next(1) }, cashBalance: '1500', bankBalance: '9000', savingsBalance: '6000',
  expenses: [
    { name: 'Food and groceries', amount: '3000', categoryKey: 'food', tracking: 'ENVELOPE', nextDate: today }, { name: 'Transportation', amount: '1200', categoryKey: 'transport', tracking: 'ENVELOPE', nextDate: today },
    { name: 'Internet and subscriptions', amount: '800', categoryKey: 'internet', tracking: 'BILL', nextDate: next(10) }, { name: 'Household share', amount: '4000', categoryKey: 'family', tracking: 'BILL', nextDate: next(5) },
  ],
  debts: [{ name: 'Installment', monthlyPayment: '1000', nextDate: next(15) }], goal: { name: 'Travel', targetAmount: '10000', monthlyContribution: '500' }, reserveMode: 'FIXED', reserveValue: '6000', allocationPercent: 80,
});

const category = new Map((await prisma.transactionCategory.findMany({ where: { userId } })).map((c) => [c.key, c]));
const bank = await prisma.financialAccount.findFirstOrThrow({ where: { userId, type: 'BANK' } });
const history = [-3, -2, -1].flatMap((offset, index) => {
  const on = (day: number) => addDays(startOfMonth(addMonths(month, offset)), day - 1);
  return [
    ['INCOME', 'salary', '15000', on(1), 'Salary'], ['EXPENSE', 'family', '4000', on(5), 'Household share'], ['EXPENSE', 'food', String(2700 + index * 180), on(12), 'Groceries'],
    ['EXPENSE', 'transport', String(1100 + index * 60), on(14), 'Transport'], ['EXPENSE', 'internet', '800', on(10), 'Internet'], ['EXPENSE', 'debt', '1000', on(15), 'Installment'],
    ['EXPENSE', 'dining', String(900 + index * 250), on(20), 'Dining out'], ['EXPENSE', 'clothing', String(600 + index * 100), on(22), 'Clothes'],
  ] as const;
});
// Past months are balanced by the opening balance so today's balance matches the one entered above.
const net = history.reduce((total, [type, , amount]) => total + (type === 'INCOME' ? Number(amount) : -Number(amount)), 0);
await prisma.financialAccount.update({ where: { id: bank.id }, data: { openingBalance: 9000 - net } });
await prisma.transaction.createMany({
  data: history.map(([type, key, amount, date, description]) => ({ userId, type, amount, currency: 'EGP', date: toDate(date), description, accountId: bank.id, categoryId: category.get(key)?.id ?? null, isEssential: category.get(key)?.isEssential ?? false })),
});
await prisma.monthlyBudget.createMany({
  data: ([['food', '3000'], ['transport', '1200'], ['family', '4000'], ['internet', '800'], ['debt', '1000'], ['dining', '1000'], ['clothing', '700']] as const).flatMap(([key, amount]) => {
    const found = category.get(key);
    return found ? [{ userId, month, currency: 'EGP', categoryId: found.id, amount }] : [];
  }),
});
await prisma.wishlistItem.createMany({
  data: [
    { userId, currency: 'EGP', name: 'Smartphone', price: '12000', classification: 'IMPORTANT', necessity: 75, urgency: 70, personalImportance: 80, postponementImpact: 60, categoryId: category.get('electronics')?.id ?? null },
    { userId, currency: 'EGP', name: 'Headphones', price: '2000', classification: 'LUXURY', necessity: 20, urgency: 25, personalImportance: 60, postponementImpact: 10, categoryId: category.get('electronics')?.id ?? null },
    { userId, currency: 'EGP', name: 'Clothes', price: '1500', classification: 'ESSENTIAL', necessity: 70, urgency: 60, personalImportance: 50, postponementImpact: 40, categoryId: category.get('clothing')?.id ?? null },
    { userId, currency: 'EGP', name: 'Gym equipment', price: '3000', classification: 'LUXURY', necessity: 30, urgency: 20, personalImportance: 65, postponementImpact: 15, categoryId: category.get('fitness')?.id ?? null },
  ],
});
await app.get(PlanService).generate(userId);
console.log(`Demo account ready (sample data): ${EMAIL} / ${PASSWORD}`);
await app.close();

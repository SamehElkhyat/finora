import { z } from 'zod';
import {
  amountSchema, currencySchema, dateSchema, FREQUENCIES, httpUrlSchema, idSchema, LOCALES, monthSchema, nameSchema, notesSchema, pageSchema, percentSchema,
  positiveAmountSchema, signedAmountSchema,
} from './common.js';

/**
 * Makes every field optional and removes defaults. Plain `.partial()` would fill missing fields with
 * their defaults, so a PATCH that renames an item would silently reset everything else.
 */
type PatchShape<S extends z.ZodRawShape> = { [K in keyof S]: z.ZodOptional<S[K] extends z.ZodDefault<infer Inner> ? Inner : S[K]> };
const patchOf = <S extends z.ZodRawShape>(schema: z.ZodObject<S>): z.ZodObject<PatchShape<S>> => z.object(Object.fromEntries(
  Object.entries(schema.shape).map(([key, field]) => [key, z.optional(field instanceof z.ZodDefault ? field.removeDefault() : field)]),
)) as unknown as z.ZodObject<PatchShape<S>>;

const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

// ── Auth and user ───────────────────────────────────────────────────────────
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const passwordSchema = z.string().min(10, 'password').max(128)
  .refine((value) => /\p{L}/u.test(value) && /[^\p{L}]/u.test(value), 'password');
export const registerSchema = z.object({ fullName: nameSchema, email: emailSchema, password: passwordSchema, locale: z.enum(LOCALES).default('en') });
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });
export const updateUserSchema = z.object({
  fullName: nameSchema,
  timezone: z.string().max(64).refine((zone) => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } }, 'invalid'),
}).partial();

const weight = z.number().min(0).max(1);
export const weightsSchema = z.object({ necessity: weight, urgency: weight, personalImportance: weight, postponementImpact: weight, deadline: weight })
  .refine((w) => Object.values(w).some((value) => value > 0), 'weights');
export const NOTIFICATION_TYPES = ['BUDGET_WARNING', 'UPCOMING_OBLIGATION', 'SAVINGS_MILESTONE', 'PURCHASE_REMINDER', 'FINANCIAL_INSIGHT', 'MONTHLY_SUMMARY'] as const;
export const updatePreferencesSchema = z.object({
  locale: z.enum(LOCALES),
  theme: z.enum(['dark', 'light', 'system']),
  notificationFrequency: z.enum(['DAILY', 'WEEKLY', 'OFF']),
  mutedNotifications: z.array(z.enum(NOTIFICATION_TYPES)),
  aiEnabled: z.boolean(),
  priorityWeights: weightsSchema,
}).partial();

// ── Financial profile ───────────────────────────────────────────────────────
export const updateProfileSchema = z.object({
  /** Only accepted while no money records exist; amounts are never converted. */
  currency: currencySchema,
  incomeStability: z.enum(['STABLE', 'VARIABLE', 'IRREGULAR']),
  reserveMode: z.enum(['FIXED', 'MONTHS_OF_ESSENTIALS']),
  reserveValue: amountSchema,
  allocationPercent: percentSchema,
}).partial();
export const onboardingSchema = z.object({
  currency: currencySchema.default('EGP'),
  incomeStability: z.enum(['STABLE', 'VARIABLE', 'IRREGULAR']).default('STABLE'),
  salary: z.object({ amount: positiveAmountSchema, nextDate: dateSchema }).nullish(),
  additionalIncome: z.object({ amount: positiveAmountSchema, nextDate: dateSchema }).nullish(),
  cashBalance: amountSchema.default('0'),
  bankBalance: amountSchema.default('0'),
  savingsBalance: amountSchema.default('0'),
  expenses: z.array(z.object({
    name: nameSchema, amount: positiveAmountSchema, categoryKey: z.string().max(40), tracking: z.enum(['BILL', 'ENVELOPE']), nextDate: dateSchema,
  })).max(30).default([]),
  debts: z.array(z.object({ name: nameSchema, monthlyPayment: positiveAmountSchema, nextDate: dateSchema, endDate: dateSchema.nullish() })).max(10).default([]),
  goal: z.object({ name: nameSchema, targetAmount: positiveAmountSchema, monthlyContribution: amountSchema.default('0') }).nullish(),
  reserveMode: z.enum(['FIXED', 'MONTHS_OF_ESSENTIALS']).default('FIXED'),
  reserveValue: amountSchema.default('0'),
  allocationPercent: percentSchema.default(80),
});

// ── Accounts, categories, income ────────────────────────────────────────────
export const accountSchema = z.object({
  name: nameSchema,
  type: z.enum(['CASH', 'BANK', 'SAVINGS', 'OTHER']),
  currency: currencySchema,
  openingBalance: z.string().trim().regex(/^-?\d{1,13}(\.\d{1,2})?$/, 'amount').default('0'),
  isSpendable: z.boolean().optional(),
});
export const updateAccountSchema = z.object({ name: nameSchema, isSpendable: z.boolean() }).partial();
export const categorySchema = z.object({ name: nameSchema, kind: z.enum(['INCOME', 'EXPENSE']), isEssential: z.boolean().default(false) });
export const updateCategorySchema = z.object({ name: nameSchema, isEssential: z.boolean() }).partial();

const scheduleShape = {
  frequency: z.enum(FREQUENCIES).default('MONTHLY'),
  intervalDays: z.number().int().min(1).max(3650).nullish(),
  startDate: dateSchema,
  endDate: dateSchema.nullish(),
};
type ScheduleInput = { frequency?: string | undefined; intervalDays?: number | null | undefined; startDate?: string | undefined; endDate?: string | null | undefined };
const checkSchedule = (value: ScheduleInput, ctx: z.RefinementCtx) => {
  if (value.frequency === 'CUSTOM' && !value.intervalDays) ctx.addIssue({ code: 'custom', path: ['intervalDays'], message: 'required' });
  if (value.startDate && value.endDate && value.endDate < value.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'dateOrder' });
};
const incomeShape = z.object({
  name: nameSchema, amount: positiveAmountSchema, ...scheduleShape,
  isConfirmed: z.boolean().default(true), reliabilityPercent: percentSchema.default(100), isActive: z.boolean().default(true),
});
export const incomeSourceSchema = incomeShape.superRefine(checkSchedule);
export const updateIncomeSourceSchema = patchOf(incomeShape).superRefine(checkSchedule);
export const receiveIncomeSchema = z.object({ occurrenceDate: dateSchema, accountId: idSchema, amount: positiveAmountSchema, date: dateSchema });

// ── Transactions ────────────────────────────────────────────────────────────
const transactionBase = { accountId: idSchema, date: dateSchema, description: z.string().trim().max(200).default(''), notes: notesSchema };
export const createTransactionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('INCOME'), amount: positiveAmountSchema, categoryId: idSchema, ...transactionBase }),
  z.object({ type: z.literal('EXPENSE'), amount: positiveAmountSchema, categoryId: idSchema, ...transactionBase }),
  z.object({ type: z.literal('TRANSFER'), amount: positiveAmountSchema, toAccountId: idSchema, ...transactionBase }),
  z.object({ type: z.literal('ADJUSTMENT'), amount: signedAmountSchema, ...transactionBase }),
]);
export const updateTransactionSchema = z.object({
  amount: positiveAmountSchema, categoryId: idSchema, date: dateSchema, description: z.string().trim().max(200), notes: notesSchema,
}).partial();
export const refundSchema = z.object({ amount: positiveAmountSchema, date: dateSchema, accountId: idSchema.optional(), notes: notesSchema });
export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER', 'REFUND', 'ADJUSTMENT'] as const;
export const transactionQuerySchema = pageSchema.extend({
  type: z.enum(TRANSACTION_TYPES).optional(), accountId: idSchema.optional(), categoryId: idSchema.optional(),
  from: dateSchema.optional(), to: dateSchema.optional(), search: z.string().trim().max(100).optional(),
  sort: z.enum(['date', 'amount']).default('date'), order: z.enum(['asc', 'desc']).default('desc'),
});

// ── Expenses and budgets ────────────────────────────────────────────────────
const recurringShape = z.object({
  name: nameSchema, amount: positiveAmountSchema, categoryId: idSchema, ...scheduleShape,
  isEssential: z.boolean().default(true), priority: z.number().int().min(1).max(5).default(3),
  tracking: z.enum(['BILL', 'ENVELOPE']).default('BILL'), isActive: z.boolean().default(true), notes: notesSchema,
});
export const recurringExpenseSchema = recurringShape.superRefine(checkSchedule);
export const updateRecurringExpenseSchema = patchOf(recurringShape).superRefine(checkSchedule);
export const obligationSchema = z.object({
  name: nameSchema, amount: positiveAmountSchema, dueDate: dateSchema, categoryId: idSchema,
  isEssential: z.boolean().default(true), priority: z.number().int().min(1).max(5).default(3), notes: notesSchema,
});
export const updateObligationSchema = patchOf(obligationSchema);
export const payObligationSchema = z.object({ accountId: idSchema, amount: positiveAmountSchema, date: dateSchema, settles: z.boolean().default(true) });
export const obligationQuerySchema = z.object({ status: z.enum(['PENDING', 'PAID', 'SKIPPED']).optional(), from: dateSchema.optional(), to: dateSchema.optional() });
export const budgetQuerySchema = z.object({ month: monthSchema.optional() });
export const saveBudgetSchema = z.object({
  month: monthSchema,
  lines: z.array(z.object({ categoryId: idSchema, amount: amountSchema })).max(100),
});

// ── Wishlist and planning ───────────────────────────────────────────────────
export const CLASSIFICATIONS = ['ESSENTIAL', 'IMPORTANT', 'LUXURY'] as const;
export const wishlistItemSchema = z.object({
  name: nameSchema, description: z.string().trim().max(500).nullish(), price: positiveAmountSchema, categoryId: idSchema.nullish(),
  classification: z.enum(CLASSIFICATIONS).default('IMPORTANT'),
  necessity: percentSchema.default(50), urgency: percentSchema.default(50), personalImportance: percentSchema.default(50), postponementImpact: percentSchema.default(30),
  priorityOverride: percentSchema.nullish(), neededBy: dateSchema.nullish(),
  monthlyPriceChangePercent: z.number().min(-50).max(50).default(0),
  productUrl: httpUrlSchema, imageUrl: httpUrlSchema, notes: notesSchema,
});
export const updateWishlistItemSchema = patchOf(wishlistItemSchema).extend({ status: z.enum(['ACTIVE', 'DEFERRED']).optional() });
export const WISHLIST_VIEWS = ['all', 'essential', 'important', 'luxury', 'ready', 'saving', 'planned', 'purchased', 'deferred'] as const;
export const wishlistQuerySchema = z.object({ view: z.enum(WISHLIST_VIEWS).default('all'), search: z.string().trim().max(100).optional() });
export const purchaseItemSchema = z.object({ accountId: idSchema, amount: positiveAmountSchema, date: dateSchema, categoryId: idSchema });
export const evaluatePurchaseSchema = z.union([z.object({ wishlistItemId: idSchema }), wishlistItemSchema]);
export const planDecisionSchema = z.object({
  decision: z.enum(['SUGGESTED', 'ACCEPTED', 'REJECTED']), month: monthSchema.nullish(), isLocked: z.boolean(), monthlyLimit: positiveAmountSchema.nullish(),
}).partial();

// ── Goals and simulations ───────────────────────────────────────────────────
export const savingsGoalSchema = z.object({
  name: nameSchema, type: z.enum(['EMERGENCY_FUND', 'PURCHASE', 'OTHER']).default('OTHER'), targetAmount: positiveAmountSchema, targetDate: dateSchema.nullish(),
  monthlyContribution: amountSchema.default('0'), priority: z.number().int().min(1).max(5).default(3), wishlistItemId: idSchema.nullish(),
});
export const updateSavingsGoalSchema = patchOf(savingsGoalSchema).extend({ status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']).optional() });
/** Negative amounts return money from the goal to safe-to-spend. */
export const contributionSchema = z.object({ amount: signedAmountSchema, date: dateSchema, notes: notesSchema });

const offset = z.number().int().min(0).max(11).default(0);
export const adjustmentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PURCHASE'), name: nameSchema, amount: positiveAmountSchema, monthOffset: offset, wishlistItemId: idSchema.nullish() }),
  z.object({ type: z.literal('ONE_OFF_EXPENSE'), name: nameSchema, amount: positiveAmountSchema, monthOffset: offset }),
  z.object({ type: z.literal('INCOME_CHANGE'), monthlyDelta: signedAmountSchema, monthOffset: offset }),
  z.object({ type: z.literal('EXPENSE_CHANGE'), monthlyDelta: signedAmountSchema, monthOffset: offset }),
  z.object({ type: z.literal('EXTRA_SAVING'), monthlyAmount: positiveAmountSchema }),
  z.object({ type: z.literal('POSTPONE_ITEM'), wishlistItemId: idSchema, monthOffset: offset }),
]);
export const simulationSchema = z.object({ name: nameSchema, adjustments: z.array(adjustmentSchema).min(1).max(10) });

// ── Advisor, insights, reports ──────────────────────────────────────────────
export const advisorMessageSchema = z.object({ content: z.string().trim().min(1).max(2000) });
export const notificationQuerySchema = pageSchema.extend({ unreadOnly: queryBoolean.optional() });
export const reportQuerySchema = z.object({ from: monthSchema, to: monthSchema })
  .refine((range) => range.from <= range.to, { path: ['to'], message: 'dateOrder' });
export const monthlyReportQuerySchema = z.object({ month: monthSchema });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type TransactionQuery = z.infer<typeof transactionQuerySchema>;
export type RecurringExpenseInput = z.infer<typeof recurringExpenseSchema>;
export type ObligationInput = z.infer<typeof obligationSchema>;
export type WishlistItemInput = z.infer<typeof wishlistItemSchema>;
export type SavingsGoalInput = z.infer<typeof savingsGoalSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type SimulationInput = z.infer<typeof simulationSchema>;
export type PreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type PlanDecisionInput = z.infer<typeof planDecisionSchema>;
export type IncomeSourceInput = z.infer<typeof incomeSourceSchema>;

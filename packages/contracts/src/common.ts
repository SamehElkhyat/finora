import { z } from 'zod';

/** Validation messages are translation keys, so the API and the forms report the same thing. */
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type': return issue.input === undefined || issue.input === null ? 'required' : 'invalid';
      case 'too_small': return issue.origin === 'string' && issue.minimum === 1 ? 'required' : 'tooSmall';
      case 'too_big': return 'tooBig';
      case 'invalid_format': return issue.format === 'email' ? 'email' : issue.format === 'url' ? 'url' : 'invalid';
      default: return 'invalid';
    }
  },
});

export const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED'] as const;
export const LOCALES = ['en', 'ar'] as const;
export const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM'] as const;

/** Money travels as a decimal string. Numbers would lose precision in JSON. */
export const amountSchema = z.string().trim().regex(/^\d{1,13}(\.\d{1,2})?$/, 'amount');
export const positiveAmountSchema = amountSchema.refine((value) => Number(value) > 0, 'amountPositive');
export const signedAmountSchema = z.string().trim().regex(/^-?\d{1,13}(\.\d{1,2})?$/, 'amount').refine((value) => Number(value) !== 0, 'amountNonZero');
export const dateSchema = z.iso.date('date');
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'date');
export const idSchema = z.uuid();
export const nameSchema = z.string().trim().min(1).max(120);
export const notesSchema = z.string().trim().max(1000).nullish();
export const percentSchema = z.number().int().min(0).max(100);
export const currencySchema = z.enum(CURRENCIES);
export const httpUrlSchema = z.url({ protocol: /^https?$/ }).max(2000).nullish();

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export interface Paginated<T> { items: T[]; page: number; pageSize: number; total: number }

export const ERROR_CODES = [
  'VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'RATE_LIMITED', 'INTERNAL',
  'INVALID_CREDENTIALS', 'EMAIL_TAKEN', 'TOKEN_INVALID', 'PASSWORD_INCORRECT',
  'CURRENCY_MISMATCH', 'SAME_ACCOUNT', 'REFUND_EXCEEDS_ORIGINAL', 'NOT_REFUNDABLE', 'ALREADY_SETTLED', 'ALREADY_RECEIVED',
  'ACCOUNT_IN_USE', 'CATEGORY_IN_USE', 'WITHDRAWAL_EXCEEDS_SAVED', 'ALREADY_PURCHASED', 'ALREADY_ONBOARDED', 'LINKED_TRANSACTION',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export interface ApiError {
  code: ErrorCode;
  message: string;
  requestId?: string;
  /** Field path → validation key. */
  fields?: Record<string, string>;
}

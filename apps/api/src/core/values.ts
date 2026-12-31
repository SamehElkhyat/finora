import { toAmount } from '@finora/financial-domain';
import type { Prisma } from '../generated/prisma/client.js';

export const toDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
export const toIso = (date: Date): string => date.toISOString().slice(0, 10);
export const isoOrNull = (date: Date | null): string | null => (date ? toIso(date) : null);
export const dateOrNull = (iso: string | null | undefined): Date | null => (iso ? toDate(iso) : null);
export const amountOf = (value: Prisma.Decimal | null | undefined): string => toAmount(value?.toString() ?? 0);
/** Drops undefined keys, which Prisma would accept but exactOptional types would not express. */
export const defined = <T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };

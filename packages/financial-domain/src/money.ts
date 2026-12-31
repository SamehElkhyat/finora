import { Decimal } from 'decimal.js';

/** All supported currencies use two minor digits; amounts cross boundaries as fixed-point strings. */
export const MONEY_SCALE = 2;
export type Money = Decimal;
export type MoneyInput = string | number | Decimal;

const MoneyDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export const ZERO: Money = new MoneyDecimal(0);

export function money(value: MoneyInput): Money {
  const parsed = new MoneyDecimal(value);
  if (!parsed.isFinite()) throw new RangeError(`Invalid money amount: ${String(value)}`);
  return parsed;
}
export const toAmount = (value: MoneyInput): string => {
  const fixed = money(value).toFixed(MONEY_SCALE);
  return fixed === '-0.00' ? '0.00' : fixed;
};
export const sumMoney = (values: Iterable<MoneyInput>): Money => {
  let total = ZERO;
  for (const value of values) total = total.plus(value);
  return total;
};
export const atLeastZero = (value: Money): Money => (value.isNegative() ? ZERO : value);
export const minMoney = (first: Money, ...rest: Money[]): Money =>
  rest.reduce((lowest, value) => (value.lt(lowest) ? value : lowest), first);
/** Ratio as a plain number rounded to 4 places, or null when the denominator is not positive. */
export const ratio = (numerator: Money, denominator: Money): number | null =>
  denominator.lte(0) ? null : numerator.div(denominator).toDecimalPlaces(4).toNumber();

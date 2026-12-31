import {
  addDays, addMonths, daysBetween, daysInMonth, endOfMonth, monthOf, occurrences, startOfMonth,
  type ISODate, type MonthKey, type Schedule,
} from './dates.js';
import { atLeastZero, minMoney, money, sumMoney, ZERO, type Money } from './money.js';
import type { EngineInput, EngineRule } from './types.js';

export interface UpcomingObligation {
  id: string;
  name: string;
  amount: Money;
  dueDate: ISODate;
  isEssential: boolean;
  isDebt: boolean;
  isOverdue: boolean;
  kind: 'BILL' | 'ENVELOPE';
}

/** The amount a schedule represents in one calendar month. */
export function monthlyEquivalent(amount: string, schedule: Schedule, month: MonthKey): Money {
  const value = money(amount);
  const days = daysInMonth(month);
  switch (schedule.frequency) {
    case 'DAILY': return value.times(days);
    case 'WEEKLY': return value.times(days).div(7);
    case 'MONTHLY': return value;
    case 'QUARTERLY': return value.div(3);
    case 'YEARLY': return value.div(12);
    case 'CUSTOM': return value.times(days).div(schedule.intervalDays ?? days);
  }
}

/** Budget of an envelope over the part of [from, to] that lies in one month and in the rule's life. */
function envelopeBudget(rule: EngineRule, month: MonthKey, from: ISODate, to: ISODate): Money {
  const first = [startOfMonth(month), from, rule.startDate].reduce((a, b) => (a > b ? a : b));
  const last = [endOfMonth(month), to, rule.endDate ?? to].reduce((a, b) => (a < b ? a : b));
  if (first > last) return ZERO;
  return monthlyEquivalent(rule.amount, rule, month).times(daysBetween(first, last) + 1).div(daysInMonth(month));
}

/**
 * Everything still owed between two dates. Each obligation appears once:
 * - bills already materialised (whatever their status) suppress the matching rule occurrence;
 * - envelopes for the current month shrink by what was already spent in their category;
 * - when the window starts today, unpaid bills from the past are included as overdue.
 */
export function obligationsBetween(input: EngineInput, from: ISODate, to: ISODate): UpcomingObligation[] {
  if (from > to) return [];
  const { today } = input;
  const includesOverdue = from <= today;
  const result: UpcomingObligation[] = [];

  for (const bill of input.bills) {
    if (bill.status !== 'PENDING' || bill.dueDate > to || (bill.dueDate < from && !includesOverdue)) continue;
    const amount = atLeastZero(money(bill.amount).minus(bill.paidAmount));
    if (amount.isZero()) continue;
    result.push({
      id: bill.id, name: bill.name, amount, dueDate: bill.dueDate, isEssential: bill.isEssential,
      isDebt: bill.isDebt, isOverdue: bill.dueDate < today, kind: 'BILL',
    });
  }

  const materialised = new Set(input.bills.filter((b) => b.ruleId).map((b) => `${b.ruleId}|${b.dueDate}`));
  const spendingLeft = new Map(Object.entries(input.envelopeSpending).map(([id, spent]) => [id, atLeastZero(money(spent))]));

  for (const rule of input.rules) {
    if (rule.tracking === 'BILL') {
      for (const dueDate of occurrences(rule, from > today ? from : today, to)) {
        if (materialised.has(`${rule.id}|${dueDate}`)) continue;
        result.push({
          id: `${rule.id}|${dueDate}`, name: rule.name, amount: money(rule.amount), dueDate,
          isEssential: rule.isEssential, isDebt: rule.isDebt, isOverdue: false, kind: 'BILL',
        });
      }
      continue;
    }
    for (let month = monthOf(from); month <= monthOf(to); month = addMonths(month, 1)) {
      const isCurrentMonth = month === monthOf(today) && includesOverdue;
      // The current month's envelope covers the whole month; spending so far is deducted from it.
      let amount = envelopeBudget(rule, month, isCurrentMonth ? startOfMonth(month) : from, to);
      if (isCurrentMonth && amount.gt(0)) {
        const spent = spendingLeft.get(rule.categoryId) ?? ZERO;
        const used = minMoney(spent, amount);
        spendingLeft.set(rule.categoryId, spent.minus(used));
        amount = amount.minus(used);
      }
      if (amount.isZero()) continue;
      result.push({
        id: `${rule.id}|${month}`, name: rule.name, amount, dueDate: month === monthOf(to) ? to : endOfMonth(month),
        isEssential: rule.isEssential, isDebt: rule.isDebt, isOverdue: false, kind: 'ENVELOPE',
      });
    }
  }
  return result.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export const totalOf = (obligations: UpcomingObligation[]): Money => sumMoney(obligations.map((o) => o.amount));

/** Typical monthly cost of the active rules, used for ratios and the months-based reserve. */
export function typicalMonthlyCost(input: EngineInput, filter: (rule: EngineRule) => boolean): Money {
  const month = monthOf(input.today);
  return sumMoney(
    input.rules
      .filter((rule) => filter(rule) && (!rule.endDate || rule.endDate >= input.today))
      .map((rule) => monthlyEquivalent(rule.amount, rule, month)),
  );
}

const NO_INCOME_HORIZON_DAYS = 30;
const MAX_HORIZON_DAYS = 62;

/** Next date after `after` on which the user's largest income is expected. */
export function nextMainIncomeDate(input: EngineInput, after: ISODate): ISODate | null {
  const month = monthOf(input.today);
  const candidates = input.incomeSources
    .filter((source) => !source.id.startsWith('sim:'))
    .map((source) => ({
      size: monthlyEquivalent(source.amount, source, month),
      next: occurrences(source, addDays(after, 1), addDays(after, 366)).find((d) => !source.receivedDates.includes(d)),
    }))
    .filter((c): c is { size: Money; next: ISODate } => c.next !== undefined)
    .sort((a, b) => b.size.comparedTo(a.size));
  return candidates[0]?.next ?? null;
}

/**
 * Money in hand has to last until the next main income arrives, so obligations are protected up to
 * the day before it, and never for less than the rest of the current month.
 */
export function protectionHorizon(input: EngineInput): ISODate {
  const monthEnd = endOfMonth(monthOf(input.today));
  const next = nextMainIncomeDate(input, input.today);
  const wanted = next ? addDays(next, -1) : addDays(input.today, NO_INCOME_HORIZON_DAYS);
  const capped = [wanted, addDays(input.today, MAX_HORIZON_DAYS)].reduce((a, b) => (a < b ? a : b));
  return capped > monthEnd ? capped : monthEnd;
}

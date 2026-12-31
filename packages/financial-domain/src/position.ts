import { addMonths, endOfMonth, monthOf, occurrences, startOfMonth, type ISODate } from './dates.js';
import { atLeastZero, minMoney, money, sumMoney, toAmount, ZERO, type Money } from './money.js';
import { obligationsBetween, protectionHorizon, totalOf, typicalMonthlyCost } from './obligations.js';
import type { EngineGoal, EngineInput } from './types.js';

export interface SafeToSpend {
  /** Never negative. */
  amount: string;
  /** How much protected commitments exceed spendable money; zero when everything is covered. */
  shortfall: string;
  /** Commitments are protected up to and including this date. */
  protectedUntil: ISODate;
  breakdown: {
    spendableFunds: string;
    essentialObligations: string;
    otherObligations: string;
    reserveRequired: string;
    reserveCoveredBySavings: string;
    reserveFromSpendable: string;
    goalEarmarks: string;
    savingsCommitments: string;
    committedPurchases: string;
  };
}
export interface FinancialPosition {
  currency: string;
  asOf: ISODate;
  actualBalance: string;
  spendableBalance: string;
  heldSavings: string;
  income: { received: string; confirmedUpcoming: string; expectedUpcoming: string; total: string };
  obligations: { essentialUnpaid: string; otherUnpaid: string; overdue: string };
  plannedPurchases: string;
  projectedEndOfMonth: string;
  safeToSpend: SafeToSpend;
}

/** What a goal still needs to receive this month. Never more than what is left to its target. */
export function remainingContribution(goal: EngineGoal): Money {
  const left = atLeastZero(money(goal.targetAmount).minus(goal.savedAmount));
  return minMoney(atLeastZero(money(goal.monthlyContribution).minus(goal.contributedThisMonth)), left);
}

export function reserveTarget(input: EngineInput): Money {
  const { reserveMode, reserveValue } = input.settings;
  const base = reserveMode === 'FIXED'
    ? money(reserveValue)
    : typicalMonthlyCost(input, (rule) => rule.isEssential).times(reserveValue);
  return atLeastZero(base);
}

interface RawSafety { raw: Money; view: SafeToSpend; reserveGap: Money; spendable: Money; commitments: Money }

export function safety(input: EngineInput): RawSafety {
  const protectedUntil = protectionHorizon(input);
  const spendable = sumMoney(input.accounts.filter((a) => a.isSpendable).map((a) => a.balance));
  const held = atLeastZero(sumMoney(input.accounts.filter((a) => !a.isSpendable).map((a) => a.balance)));

  const due = obligationsBetween(input, input.today, protectedUntil);
  const essential = totalOf(due.filter((o) => o.isEssential));
  const other = totalOf(due.filter((o) => !o.isEssential));

  // Money saved in an emergency-fund goal is the reserve, so the two are not added together.
  const emergencySaved = sumMoney(input.goals.filter((g) => g.type === 'EMERGENCY_FUND').map((g) => g.savedAmount));
  const target = reserveTarget(input);
  const reserve = target.gt(emergencySaved) ? target : emergencySaved;
  const earmarks = sumMoney(input.goals.filter((g) => g.type !== 'EMERGENCY_FUND').map((g) => g.savedAmount));

  // Savings accounts back the reserve and goals first; only the uncovered part ties up spendable cash.
  const reserveGap = atLeastZero(reserve.plus(earmarks).minus(held));
  const commitments = sumMoney(input.goals.map(remainingContribution));
  const purchases = sumMoney(
    input.committedPurchases.filter((p) => p.month <= monthOf(input.today)).map((p) => p.amount),
  );
  const raw = spendable.minus(essential).minus(other).minus(reserveGap).minus(commitments).minus(purchases);
  return {
    raw, reserveGap, spendable, commitments,
    view: {
      amount: toAmount(atLeastZero(raw)),
      shortfall: toAmount(atLeastZero(raw.negated())),
      protectedUntil,
      breakdown: {
        spendableFunds: toAmount(spendable),
        essentialObligations: toAmount(essential),
        otherObligations: toAmount(other),
        reserveRequired: toAmount(reserve),
        reserveCoveredBySavings: toAmount(minMoney(held, reserve)),
        reserveFromSpendable: toAmount(atLeastZero(reserve.minus(held))),
        goalEarmarks: toAmount(atLeastZero(earmarks.minus(atLeastZero(held.minus(reserve))))),
        savingsCommitments: toAmount(commitments),
        committedPurchases: toAmount(purchases),
      },
    },
  };
}

export const calculateSafeToSpend = (input: EngineInput): SafeToSpend => safety(input).view;

/** Income still to come this month. Late, unrecorded income counts as upcoming until it is recorded. */
export function upcomingIncome(input: EngineInput, from: ISODate, to: ISODate, applyReliability: boolean) {
  let confirmed = ZERO;
  let expected = ZERO;
  for (const source of input.incomeSources) {
    const dates = occurrences(source, from, to).filter((date) => !source.receivedDates.includes(date));
    const share = applyReliability ? source.reliabilityPercent / 100 : 1;
    const total = money(source.amount).times(dates.length).times(share);
    if (source.isConfirmed) confirmed = confirmed.plus(total);
    else expected = expected.plus(total);
  }
  return { confirmed, expected, total: confirmed.plus(expected) };
}

export function calculatePosition(input: EngineInput): FinancialPosition {
  const month = monthOf(input.today);
  const actual = sumMoney(input.accounts.map((a) => a.balance));
  const spendable = sumMoney(input.accounts.filter((a) => a.isSpendable).map((a) => a.balance));
  const income = upcomingIncome(input, startOfMonth(month), endOfMonth(month), false);
  const countable = upcomingIncome(input, startOfMonth(month), endOfMonth(month), true);
  const due = obligationsBetween(input, input.today, endOfMonth(month));
  const purchases = sumMoney(input.committedPurchases.filter((p) => p.month <= month).map((p) => p.amount));
  return {
    currency: input.currency,
    asOf: input.today,
    actualBalance: toAmount(actual),
    spendableBalance: toAmount(spendable),
    heldSavings: toAmount(actual.minus(spendable)),
    income: {
      received: toAmount(input.receivedIncomeThisMonth),
      confirmedUpcoming: toAmount(income.confirmed),
      expectedUpcoming: toAmount(income.expected),
      total: toAmount(income.total.plus(input.receivedIncomeThisMonth)),
    },
    obligations: {
      essentialUnpaid: toAmount(totalOf(due.filter((o) => o.isEssential))),
      otherUnpaid: toAmount(totalOf(due.filter((o) => !o.isEssential))),
      overdue: toAmount(totalOf(due.filter((o) => o.isOverdue))),
    },
    plannedPurchases: toAmount(purchases),
    projectedEndOfMonth: toAmount(actual.plus(countable.total).minus(totalOf(due)).minus(purchases)),
    safeToSpend: calculateSafeToSpend(input),
  };
}

export const nextMonths = (today: ISODate, count: number) =>
  Array.from({ length: count }, (_, index) => addMonths(monthOf(today), index));

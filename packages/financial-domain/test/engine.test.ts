import { describe, expect, it } from 'vitest';
import {
  buildForecast, calculateHealth, calculatePosition, calculateSafeToSpend, evaluatePurchase, forecastView, generateInsights, generatePlan,
  messageCodes, money, obligationsBetween, occurrences, projectGoals, renderMessage, scorePriority, simulate, toAmount, todayIn, totalOf,
} from '../src/index.js';
import { bill, goal, income, item, makeInput, rule } from './fixtures.js';

const safe = (overrides = {}) => calculateSafeToSpend(makeInput(overrides));

describe('money', () => {
  it('has no floating-point drift', () => {
    expect(toAmount(money('0.1').plus('0.2'))).toBe('0.30');
    expect(toAmount(Array.from({ length: 1000 }).reduce<ReturnType<typeof money>>((t) => t.plus('0.01'), money(0)))).toBe('10.00');
    expect(toAmount('9999999999999999.99')).toBe('9999999999999999.99');
  });
  it('rejects invalid amounts and normalises negative zero', () => {
    expect(() => money('abc')).toThrow();
    expect(() => money(Number.NaN)).toThrow();
    expect(toAmount('-0.001')).toBe('0.00');
  });
});

describe('schedules', () => {
  it('keeps the anchor day through short months', () => {
    expect(occurrences({ frequency: 'MONTHLY', startDate: '2026-01-31' }, '2026-01-01', '2026-04-30'))
      .toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('handles weekly, quarterly, yearly and custom intervals', () => {
    expect(occurrences({ frequency: 'WEEKLY', startDate: '2026-01-01' }, '2026-01-02', '2026-01-20')).toEqual(['2026-01-08', '2026-01-15']);
    expect(occurrences({ frequency: 'QUARTERLY', startDate: '2025-11-30' }, '2026-01-01', '2026-06-30')).toEqual(['2026-02-28', '2026-05-30']);
    expect(occurrences({ frequency: 'YEARLY', startDate: '2024-02-29' }, '2026-01-01', '2028-12-31')).toEqual(['2026-02-28', '2027-02-28', '2028-02-29']);
    expect(occurrences({ frequency: 'CUSTOM', intervalDays: 10, startDate: '2026-01-01' }, '2026-01-05', '2026-01-31')).toEqual(['2026-01-11', '2026-01-21', '2026-01-31']);
  });
  it('respects start and end dates and rejects a missing interval', () => {
    expect(occurrences({ frequency: 'DAILY', startDate: '2026-01-03', endDate: '2026-01-04' }, '2026-01-01', '2026-01-31')).toHaveLength(2);
    expect(() => occurrences({ frequency: 'CUSTOM', startDate: '2026-01-01' }, '2026-01-01', '2026-02-01')).toThrow();
  });
  it('uses the user’s time zone to decide the date', () => {
    expect(todayIn('Africa/Cairo', new Date('2026-01-31T22:30:00Z'))).toBe('2026-02-01');
  });
});

describe('safe to spend', () => {
  it('protects every obligation in the brief’s example', () => {
    const result = safe();
    expect(result.amount).toBe('5000.00');
    expect(result.breakdown.essentialObligations).toBe('10000.00');
    expect(result.protectedUntil).toBe('2026-03-31');
  });
  it('is zero with a visible shortfall when funds do not cover obligations', () => {
    const result = safe({ accounts: [{ id: 'a', balance: '4000', isSpendable: true }] });
    expect(result).toMatchObject({ amount: '0.00', shortfall: '6000.00' });
  });
  it('does not subtract a paid bill again', () => {
    const paid = bill({ id: 'b', ruleId: 'other', amount: '4000', dueDate: '2026-03-05', status: 'PAID', paidAmount: '4000' });
    expect(safe({ bills: [paid], accounts: [{ id: 'a', balance: '11000', isSpendable: true }] }).amount).toBe('5000.00');
  });
  it('counts a materialised bill and its rule once', () => {
    expect(safe({ bills: [bill({ ruleId: 'other', amount: '4000', dueDate: '2026-03-05' })] }).amount).toBe('5000.00');
  });
  it('reserves only the unpaid part of a partly paid bill, and nothing for a skipped one', () => {
    expect(safe({ bills: [bill({ amount: '900', paidAmount: '400' })] }).amount).toBe('4500.00');
    expect(safe({ bills: [bill({ amount: '900', status: 'SKIPPED' })] }).amount).toBe('5000.00');
  });
  it('reduces an envelope by spending in its category, so groceries are not counted twice', () => {
    const spent = { envelopeSpending: { food: '1000' }, accounts: [{ id: 'a', balance: '14000', isSpendable: true }] };
    expect(safe(spent).amount).toBe('5000.00');
  });
  it('lets overspending an envelope reduce safe-to-spend without a negative reservation', () => {
    const spent = { envelopeSpending: { food: '3500' }, accounts: [{ id: 'a', balance: '11500', isSpendable: true }] };
    expect(safe(spent).amount).toBe('4500.00');
  });
  it('shares category spending between two envelopes only once', () => {
    const rules = [rule({ id: 'a', amount: '1000', categoryId: 'food', tracking: 'ENVELOPE' }), rule({ id: 'b', amount: '1000', categoryId: 'food', tracking: 'ENVELOPE' })];
    expect(safe({ rules, envelopeSpending: { food: '1500' } }).breakdown.essentialObligations).toBe('500.00');
  });
  it('includes overdue bills', () => {
    expect(safe({ bills: [bill({ amount: '700', dueDate: '2026-02-10' })] }).amount).toBe('4300.00');
  });
  it('protects bills due after month end but before the next salary', () => {
    const input = makeInput({
      today: '2026-03-28', incomeSources: [income({ startDate: '2026-01-25', receivedDates: ['2026-03-25'] })],
      rules: [rule({ id: 'rent', amount: '4000', startDate: '2026-01-05' })],
    });
    const result = calculateSafeToSpend(input);
    expect(result.protectedUntil).toBe('2026-04-24');
    expect(result.amount).toBe('11000.00');
  });
  it('does not end protection when only a small side income arrives', () => {
    const input = makeInput({
      today: '2026-03-28', rules: [rule({ id: 'rent', amount: '4000', startDate: '2026-01-05' })],
      incomeSources: [income({ startDate: '2026-01-25', receivedDates: ['2026-03-25'] }), income({ id: 'side', amount: '300', startDate: '2026-01-01', receivedDates: [] })],
    });
    expect(calculateSafeToSpend(input).amount).toBe('11000.00');
  });
  it('never counts income that has not arrived', () => {
    const input = { incomeSources: [income({ startDate: '2026-01-20', receivedDates: [] })], accounts: [{ id: 'a', balance: '0', isSpendable: true }] };
    expect(safe(input).amount).toBe('0.00');
  });
  it('uses savings accounts to cover the reserve before touching spendable cash', () => {
    const settings = { reserveMode: 'FIXED' as const, reserveValue: '3000', allocationPercent: 100 };
    expect(safe({ settings }).amount).toBe('2000.00');
    const withSavings = safe({ settings, accounts: [{ id: 'a', balance: '15000', isSpendable: true }, { id: 's', balance: '2500', isSpendable: false }] });
    expect(withSavings.amount).toBe('4500.00');
    expect(withSavings.breakdown).toMatchObject({ reserveCoveredBySavings: '2500.00', reserveFromSpendable: '500.00' });
  });
  it('supports a reserve measured in months of essentials', () => {
    const settings = { reserveMode: 'MONTHS_OF_ESSENTIALS' as const, reserveValue: '0.2', allocationPercent: 100 };
    expect(safe({ settings }).amount).toBe('3000.00');
  });
  it('protects goal money and this month’s remaining contribution', () => {
    expect(safe({ goals: [goal({ savedAmount: '1500', monthlyContribution: '1000', contributedThisMonth: '400' })] }).amount).toBe('2900.00');
  });
  it('does not add an emergency-fund goal on top of the reserve it fills', () => {
    const settings = { reserveMode: 'FIXED' as const, reserveValue: '2000', allocationPercent: 100 };
    expect(safe({ settings, goals: [goal({ type: 'EMERGENCY_FUND', savedAmount: '2000', monthlyContribution: '0' })] }).amount).toBe('3000.00');
  });
  it('subtracts purchases already committed for this month', () => {
    expect(safe({ committedPurchases: [{ itemId: 'x', name: 'X', amount: '1200', month: '2026-03' }] }).amount).toBe('3800.00');
  });
  it('has breakdown lines that add up', () => {
    const { amount, breakdown: b } = safe({
      settings: { reserveMode: 'FIXED', reserveValue: '1000', allocationPercent: 100 }, goals: [goal({ savedAmount: '800', monthlyContribution: '200' })],
      accounts: [{ id: 'a', balance: '15000', isSpendable: true }, { id: 's', balance: '1300', isSpendable: false }],
    });
    const total = [b.essentialObligations, b.otherObligations, b.reserveFromSpendable, b.goalEarmarks, b.savingsCommitments, b.committedPurchases]
      .reduce((left, line) => left.minus(line), money(b.spendableFunds));
    expect(toAmount(total)).toBe(amount);
  });
});

describe('position', () => {
  it('keeps received, confirmed and expected income apart', () => {
    const input = makeInput({
      today: '2026-03-10', receivedIncomeThisMonth: '15000',
      incomeSources: [income(), income({ id: 'bonus', amount: '1000', startDate: '2026-03-20', receivedDates: [] }), income({ id: 'gig', amount: '2000', startDate: '2026-03-25', isConfirmed: false, reliabilityPercent: 50, receivedDates: [] })],
    });
    expect(calculatePosition(input).income).toEqual({ received: '15000.00', confirmedUpcoming: '1000.00', expectedUpcoming: '2000.00', total: '18000.00' });
  });
  it('discounts uncertain income in the projection', () => {
    const base = makeInput({ rules: [] });
    const gig = income({ id: 'gig', amount: '2000', startDate: '2026-03-25', isConfirmed: false, reliabilityPercent: 50, receivedDates: [] });
    expect(calculatePosition({ ...base, incomeSources: [income(), gig] }).projectedEndOfMonth).toBe('16000.00');
  });
  it('shows a negative projected balance honestly', () => {
    const p = calculatePosition(makeInput({ accounts: [{ id: 'a', balance: '2000', isSpendable: true }] }));
    expect(p.projectedEndOfMonth).toBe('-8000.00');
    expect(p.safeToSpend.amount).toBe('0.00');
  });
  it('prorates an envelope that starts mid-month', () => {
    const input = makeInput({ today: '2026-03-16', rules: [rule({ amount: '3100', tracking: 'ENVELOPE', startDate: '2026-03-17' })] });
    expect(toAmount(totalOf(obligationsBetween(input, '2026-03-16', '2026-03-31')))).toBe('1500.00');
  });
});

describe('forecast', () => {
  it('adds each month’s surplus as capacity', () => {
    const view = forecastView(buildForecast(makeInput(), 3));
    expect(view.map((m) => m.purchaseCapacity)).toEqual(['5000.00', '5000.00', '5000.00']);
    expect(view.map((m) => m.endBalance)).toEqual(['5000.00', '10000.00', '15000.00']);
  });
  it('offers only the configured share of future surplus', () => {
    const settings = { reserveMode: 'FIXED' as const, reserveValue: '0', allocationPercent: 60 };
    expect(forecastView(buildForecast(makeInput({ settings }), 3)).map((m) => m.purchaseCapacity)).toEqual(['5000.00', '3000.00', '3000.00']);
  });
  it('holds money back today for a large bill later', () => {
    const forecast = buildForecast(makeInput({ bills: [bill({ amount: '12000', dueDate: '2026-04-20' })] }), 4);
    // 5,000 + 5,000 of surplus by April cannot cover 12,000, so nothing is free until May.
    expect(forecastView(forecast).map((m) => m.purchaseCapacity)).toEqual(['0.00', '0.00', '3000.00', '5000.00']);
    expect(toAmount(forecast.availableNow)).toBe('0.00');
  });
});

describe('priority score', () => {
  it('uses the documented weights', () => {
    const result = scorePriority(item({ necessity: 100, urgency: 80, personalImportance: 60, postponementImpact: 40, neededBy: '2026-03-01' }), '2026-03-01');
    expect(result.score).toBe(80); // 30 + 20 + 9 + 6 + 15
  });
  it('normalises custom weights and survives all-zero weights', () => {
    const only = { necessity: 5, urgency: 0, personalImportance: 0, postponementImpact: 0, deadline: 0 };
    expect(scorePriority(item({ necessity: 70 }), '2026-03-01', only).score).toBe(70);
    const zero = { necessity: 0, urgency: 0, personalImportance: 0, postponementImpact: 0, deadline: 0 };
    expect(scorePriority(item(), '2026-03-01', zero).score).toBe(43);
  });
  it('honours a manual override', () => {
    expect(scorePriority(item({ priorityOverride: 90 }), '2026-03-01')).toMatchObject({ score: 90, isOverridden: true });
  });
});

describe('purchase evaluation', () => {
  it('approves something that fits', () => {
    expect(evaluatePurchase(makeInput(), item())).toMatchObject({ action: 'BUY_NOW', affordability: 'AFFORDABLE_NOW', feasibility: 100, suggestedDate: '2026-03-01' });
  });
  it('keeps the 12,000 phone away from essentials although the balance covers it', () => {
    const result = evaluatePurchase(makeInput(), item({ price: '12000', necessity: 100, urgency: 100, personalImportance: 100, postponementImpact: 100, priorityOverride: 100 }));
    expect(result.action).toBe('SAVE_FIRST');
    expect(result.suggestedMonth).toBe('2026-05');
    expect(result.constraints.map((c) => c.code)).toContain('constraint.balanceIsProtected');
    expect(result.fundingSchedule.reduce((t, s) => t.plus(s.amount), money(0)).toNumber()).toBe(12000);
  });
  it('plans next month when one more salary is enough', () => {
    expect(evaluatePurchase(makeInput(), item({ price: '8000' })).action).toBe('PLAN_NEXT_MONTH');
  });
  it('waits for income arriving later this month', () => {
    const input = makeInput({ incomeSources: [income({ startDate: '2026-01-20', receivedDates: [] })], accounts: [{ id: 'a', balance: '1000', isSpendable: true }], rules: [] });
    expect(evaluatePurchase(input, item({ price: '3000' }))).toMatchObject({ action: 'BUY_THIS_MONTH', suggestedDate: '2026-03-20' });
  });
  it('postpones a low-priority item that would use most of the safe money', () => {
    expect(evaluatePurchase(makeInput(), item({ price: '4000', classification: 'LUXURY', priorityOverride: 10 })).action).toBe('POSTPONE');
  });
  it('looks for a cheaper option when an urgent need cannot meet its deadline', () => {
    const result = evaluatePurchase(makeInput(), item({ price: '12000', priorityOverride: 90, neededBy: '2026-03-20' }));
    expect(result.action).toBe('FIND_CHEAPER_ALTERNATIVE');
    expect(result.affordableBudget).toBe('5000.00');
  });
  it('does not recommend anything when expenses exceed income', () => {
    const input = makeInput({ incomeSources: [income({ amount: '8000' })], accounts: [{ id: 'a', balance: '9000', isSpendable: true }] });
    expect(evaluatePurchase(input, item({ priorityOverride: 100 }))).toMatchObject({ action: 'NOT_RECOMMENDED', suggestedMonth: null });
  });
  it('uses money saved in a linked goal', () => {
    const input = makeInput({ goals: [goal({ id: 'g', targetAmount: '8000', savedAmount: '6000', monthlyContribution: '0' })], accounts: [{ id: 'a', balance: '21000', isSpendable: true }] });
    expect(evaluatePurchase(input, item({ price: '8000', linkedGoalId: 'g' }))).toMatchObject({ action: 'BUY_NOW', alreadySaved: '6000.00', remaining: '2000.00' });
  });
  it('accounts for expected price growth', () => {
    const result = evaluatePurchase(makeInput(), item({ price: '9900', monthlyPriceChangePercent: 5 }));
    expect(result.suggestedMonth).toBe('2026-05'); // 10,395 in April no longer fits 10,000
  });
});

describe('monthly planner', () => {
  const wishlist = [
    item({ id: 'phone', name: 'Phone', price: '12000', necessity: 90, urgency: 80 }),
    item({ id: 'headphones', price: '2000', classification: 'LUXURY', necessity: 10, urgency: 20 }),
    item({ id: 'clothes', price: '1500', necessity: 60, urgency: 50 }),
    item({ id: 'gym', price: '3000', classification: 'LUXURY', necessity: 20, urgency: 10 }),
  ];
  const monthFor = (plan: ReturnType<typeof generatePlan>, id: string) => plan.items.find((i) => i.itemId === id)?.month;

  it('never advises buying now an item it placed in a later month', () => {
    const { items, months } = generatePlan(makeInput(), wishlist);
    const later = items.filter((i) => i.month && i.month > (months[0]?.month ?? ''));
    expect(later.length).toBeGreaterThan(1);
    for (const i of later) expect(['BUY_NOW', 'BUY_THIS_MONTH']).not.toContain(i.action);
  });

  it('never allocates more than a month’s capacity or the same money twice', () => {
    const plan = generatePlan(makeInput(), wishlist);
    let capacity = money(0);
    let purchases = money(0);
    for (const month of plan.months) {
      expect(money(month.left).gte(0)).toBe(true);
      capacity = capacity.plus(month.capacity);
      purchases = purchases.plus(month.purchases);
      expect(purchases.lte(capacity)).toBe(true);
    }
  });
  it('fits small items early without delaying the top priority', () => {
    const plan = generatePlan(makeInput(), wishlist);
    expect(monthFor(plan, 'phone')).toBe('2026-05');
    expect(monthFor(plan, 'clothes')).toBe('2026-03');
    expect(plan.items.every((i) => i.status === 'SCHEDULED')).toBe(true);
  });
  it('spreads a 12,000 phone over four months at 3,000 a month', () => {
    const input = makeInput({ incomeSources: [income({ amount: '13000' })], accounts: [{ id: 'a', balance: '13000', isSpendable: true }] });
    const [phone] = generatePlan(input, [wishlist[0]!]).items;
    expect(phone).toMatchObject({ month: '2026-06', monthlySaving: '3000.00' });
    expect(phone?.fundingSchedule).toHaveLength(4);
  });
  it('keeps user decisions and reports a conflict instead of moving them', () => {
    const plan = generatePlan(makeInput(), wishlist, [
      { itemId: 'phone', month: '2026-03', isRejected: false, monthlyLimit: null }, { itemId: 'gym', month: null, isRejected: true, monthlyLimit: null },
    ]);
    expect(plan.items.find((i) => i.itemId === 'phone')).toMatchObject({ month: '2026-03', status: 'CONFLICT', uncovered: '7000.00' });
    expect(plan.items.find((i) => i.itemId === 'gym')).toMatchObject({ status: 'REJECTED', month: null });
    expect(monthFor(plan, 'clothes')).not.toBe('2026-03');
  });
  it('respects a monthly saving limit', () => {
    const plan = generatePlan(makeInput(), [wishlist[0]!], [{ itemId: 'phone', month: null, isRejected: false, monthlyLimit: '2000' }]);
    expect(plan.items[0]).toMatchObject({ month: '2026-08', monthlySaving: '2000.00' });
  });
  it('leaves an unreachable item unscheduled', () => {
    expect(generatePlan(makeInput(), [item({ price: '900000' })]).items[0]).toMatchObject({ status: 'UNSCHEDULED', month: null });
  });
  it('is deterministic', () => {
    expect(generatePlan(makeInput(), wishlist)).toEqual(generatePlan(makeInput(), [...wishlist].reverse()));
  });
  it('plans with variable income at its reliable share', () => {
    const input = makeInput({ incomeSources: [income({ isConfirmed: false, reliabilityPercent: 80 })] });
    expect(generatePlan(input, []).months[1]?.capacity).toBe('2000.00');
  });
});

describe('savings goals', () => {
  it('projects completion and the required contribution', () => {
    const [result] = projectGoals(makeInput({ goals: [goal({ savedAmount: '1000', targetDate: '2026-07-31' })] }));
    expect(result).toMatchObject({ remaining: '5000.00', progress: 16, requiredMonthly: '1000.00', completionMonth: '2026-07', feasibility: 'ON_TRACK' });
  });
  it('does not fund two goals with the same money', () => {
    const goals = [goal({ id: 'a', monthlyContribution: '4000', targetAmount: '12000', priority: 1 }), goal({ id: 'b', monthlyContribution: '4000', targetAmount: '12000', priority: 2 })];
    const [first, second] = projectGoals(makeInput({ goals }));
    expect(first?.completionMonth).toBe('2026-05');
    expect(second!.completionMonth! > '2026-05').toBe(true);
  });
  it('flags an unrealistic date and suggests another', () => {
    const [result] = projectGoals(makeInput({ goals: [goal({ targetAmount: '60000', targetDate: '2026-05-31', monthlyContribution: '3000' })] }));
    expect(result?.feasibility).toBe('UNREALISTIC');
    expect(result?.suggestedTargetDate).toBe('2027-02-28');
  });
  it('handles completed goals and missing contributions', () => {
    const goals = [goal({ id: 'a', savedAmount: '6000' }), goal({ id: 'b', monthlyContribution: '0' })];
    expect(projectGoals(makeInput({ goals })).map((g) => g.feasibility)).toEqual(['COMPLETED', 'NO_CONTRIBUTION']);
  });
});

describe('simulation', () => {
  it('does not change its input', () => {
    const input = makeInput({ goals: [goal()] });
    const before = structuredClone(input);
    simulate(input, [item()], [], [{ type: 'PURCHASE', name: 'Phone', amount: '12000', monthOffset: 0 }, { type: 'EXTRA_SAVING', monthlyAmount: '500' }]);
    expect(input).toEqual(before);
  });
  it('shows the damage of buying the phone today', () => {
    const result = simulate(makeInput(), [], [], [{ type: 'PURCHASE', name: 'Phone', amount: '12000', monthOffset: 0 }]);
    expect(result.difference).toMatchObject({ safeToSpend: '-5000.00', projectedEndOfMonth: '-12000.00' });
    expect(result.risks.map((r) => r.code)).toEqual(expect.arrayContaining(['risk.negativeBalance', 'risk.protectedMoneyUsed']));
  });
  it('is safe to buy the same phone two months later', () => {
    const result = simulate(makeInput(), [], [], [{ type: 'PURCHASE', name: 'Phone', amount: '12000', monthOffset: 2 }]);
    expect(result.risks).toEqual([]);
  });
  it('models raises and higher costs', () => {
    const raise = simulate(makeInput(), [], [], [{ type: 'INCOME_CHANGE', monthlyDelta: '2000', monthOffset: 1 }]);
    expect(raise.simulated.months[1]?.income).toBe('17000.00');
    expect(raise.difference.balanceAtHorizon).toBe('22000.00');
    const cost = simulate(makeInput(), [], [], [{ type: 'EXPENSE_CHANGE', monthlyDelta: '500', monthOffset: 0 }]);
    expect(cost.difference.safeToSpend).toBe('-500.00');
    const cut = simulate(makeInput(), [], [], [{ type: 'EXPENSE_CHANGE', monthlyDelta: '-500', monthOffset: 0 }]);
    expect(cut.difference.safeToSpend).toBe('500.00');
  });
  it('reports planned purchases that move', () => {
    const result = simulate(makeInput(), [item({ id: 'a', price: '4000' })], [], [{ type: 'ONE_OFF_EXPENSE', name: 'Repair', amount: '3000', monthOffset: 0 }]);
    expect(result.planChanges).toEqual([{ itemId: 'a', name: 'Item', from: '2026-03', to: '2026-04' }]);
  });
});

describe('health, insights and messages', () => {
  const actuals = { income: '0', essentialExpenses: '0', discretionaryExpenses: '1500', budgeted: '2000', budgetSpent: '1900' };
  it('calculates ratios and marks unknown ones', () => {
    const input = makeInput();
    const byKey = Object.fromEntries(calculateHealth(input, calculatePosition(input), actuals).map((i) => [i.key, i]));
    expect(byKey.essentialRatio).toMatchObject({ value: 0.6667, status: 'WATCH' });
    expect(byKey.debtToIncome).toMatchObject({ value: 0.0667, status: 'GOOD' });
    const empty = makeInput({ incomeSources: [], rules: [] });
    expect(calculateHealth(empty, calculatePosition(empty), { ...actuals, budgeted: '0' }).filter((i) => i.status === 'UNKNOWN').length).toBeGreaterThan(3);
  });
  it('produces unique, translated insights', () => {
    const input = makeInput({ bills: [bill({ dueDate: '2026-03-04' })], goals: [goal({ savedAmount: '3000' })], accounts: [{ id: 'a', balance: '500', isSpendable: true }] });
    const insights = generateInsights({
      input, position: calculatePosition(input), goals: projectGoals(input), plan: generatePlan(input, []), wishlist: [],
      essentialSpending: { current: '1300', previous: '1000' }, budget: { discretionaryLimit: '1000', discretionarySpent: '900' }, overBudgetCategories: [],
    });
    expect(new Set(insights.map((i) => i.dedupeKey)).size).toBe(insights.length);
    expect(insights[0]?.severity).toBe('CRITICAL');
    for (const insight of insights) {
      expect(messageCodes).toContain(insight.code);
      expect(renderMessage(insight, 'ar', 'EGP')).toMatch(/[\u0600-\u06FF]/);
      expect(renderMessage(insight, 'en', 'EGP')).not.toMatch(/undefined|NaN|\{/);
    }
  });
});

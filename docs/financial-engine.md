# Financial engine

The engine is in `packages/financial-domain`. It is a set of pure functions: the same input always gives the same result, and "today" is part of the input. This page describes the current rules. When a planning rule changes, raise `PLANNER_VERSION` so saved plans are marked as outdated.

## Safe to spend

```
safe to spend = spendable accounts
              − obligations due up to the protection date
              − reserve and goal savings not covered by savings accounts
              − savings still planned for this month
              − purchases already committed this month
```

The result is never below zero. If commitments exceed the money available, the difference is reported as a shortfall.

- **Protection date:** the day before the next main income (the largest one). It is never earlier than the end of this month and at most 62 days ahead, unless the month end is later. Without income it is 30 days ahead.
- **Obligations:** unpaid bills, including overdue ones, and what is left of this month's envelopes.
- **Reserve:** a fixed amount, or a number of months of essential costs. Money in an emergency fund goal counts as the reserve, so the larger of the two is used, not the sum.
- **Expected income is never included.** Only money already in an account can be safe to spend.

### Example

Spendable 10,500 and savings 6,000. Until the end of the month 270.97 of envelopes remain, 500 is planned for savings, and the reserve is 6,000. Savings cover the reserve, so safe to spend is 10,500 − 270.97 − 500 = **9,729.03**.

## End-of-month balance

```
all accounts + income still to come × reliability − unpaid obligations − committed purchases
```

Income that is late and not recorded still counts as upcoming.

## Forecast and purchase capacity

The forecast covers 12 months. For each month:

1. Start with spendable money after protections. Add income (multiplied by its reliability), then subtract obligations and savings.
2. Subtract bills that fall before the following income.
3. Offer only the **allocation share** (80% by default) of new surplus to purchases. Losses count in full.
4. Limit each month to the tightest later month, because money spent now is also missing later.

The result is each month's *capacity*. All items draw from one ledger of capacities, so the same money is never promised twice.

## Priority score

Each factor is 0 to 100. The score is the weighted average, rounded.

| Factor | Default weight |
| --- | --- |
| Necessity | 30% |
| Urgency | 25% |
| Personal importance | 15% |
| Effect of postponing | 15% |
| Deadline | 15% |

The deadline factor is 100 on the day and falls evenly to 0 at 180 days away. Items without a deadline get 0. Users can change the weights in Settings, and weights are scaled to total 100%. A user can also set an item's score directly.

These weights are a starting point chosen for this product, not the result of research.

## Decision for an item

Priority says how much an item matters. Feasibility says how much of its price is covered today. They are kept apart, so a high priority never makes something look affordable. Rules are checked in this order:

| Condition | Decision |
| --- | --- |
| Affordable today, and score is 30 or more or it uses at most 25% of the money available | Buy now |
| Affordable today, score under 30, uses over 50% | Postpone |
| Affordable today, score under 30, uses 25% to 50% | Buy this month |
| Not affordable within 12 months, score 30 or more, and at least 40% of the price is reachable | Find a cheaper option |
| Not affordable within 12 months, otherwise | Not recommended |
| Would miss its deadline, score 60 or more, and at least 40% is reachable | Find a cheaper option |
| Luxury with a score under 30 that needs saving | Postpone |
| Funded this month / next month / within 6 further months | Buy this month / Plan for next month / Save first |
| Takes longer | Find a cheaper option if the score is 60 or more, otherwise postpone |

A monthly price change, if set, is compounded for each month of waiting.

## Purchase plan

1. The user's decisions come first: rejected items are left out, and chosen months are kept.
2. The remaining items are placed by priority, each in the earliest month that can fund it.
3. Money is taken from the latest allowed month backwards, which leaves early months free for other items.
4. If a month chosen by the user cannot be funded, the item is marked as a conflict with the missing amount. The month is not changed.
5. An item placed in a later month never says "buy now", even if it would be affordable alone.

## Savings goals

Goals are funded in priority order from one shared forecast over 60 months. A contribution is skipped in a month that cannot afford it. If the target date cannot be met, a realistic date is suggested.

## Health indicators

These are shown separately. There is no single score, because it would hide the reason. The limits are rules of thumb, not credit criteria.

| Indicator | Good | Watch | Risk |
| --- | --- | --- | --- |
| Essentials / income | up to 60% | up to 80% | above |
| Savings rate | 10% or more | 3% or more | below |
| Other spending / income | up to 30% | up to 45% | above |
| Debt payments / income | up to 20% | up to 36% | above |
| Reserve, in months of essentials | 3 or more | 1 or more | below |
| Budget used | up to 85% | up to 100% | above |
| Bills due within 14 days / money available | up to 50% | up to 90% | above |

End-of-month balance is shown as an amount. An indicator without enough data says so.

## Simulator

A scenario applies up to ten changes to a copy of the input and runs the same functions again. Nothing is saved to the user's records. The result compares safe to spend, balances, the plan and goal dates.

## Known limits

- Changing the due day of a bill after paying it this month can create a second bill for the month. Skip the extra one.
- Interest, tax and exchange rates are not modelled.
- The forecast repeats known schedules. It does not predict new spending.

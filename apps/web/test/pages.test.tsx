import type { OverviewDto, PlanItemDto, PurchasePlanDto, SimulationDto, WishlistItemDto } from '@finora/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dashboard } from '@/features/dashboard/dashboard';
import { LoginForm } from '@/features/auth/auth-forms';
import { PlanPage } from '@/features/planning/plan-page';
import { SimulatorPage } from '@/features/planning/simulator-page';
import { WishlistPage } from '@/features/planning/wishlist-page';
import { TransactionForm } from '@/features/records/transaction-form';
import { bank, food, me, mockApi, renderApp, uuid } from './render';

const plannedItem: PlanItemDto = {
  id: 'p1', itemId: uuid(9), name: 'Smartphone', status: 'SCHEDULED', action: 'PLAN_NEXT_MONTH', score: 61, month: '2026-04', expectedDate: '2026-04-01', price: '12000.00', alreadySaved: '0.00', remaining: '12000.00', monthlySaving: '6000.00',
  fundingSchedule: [{ month: '2026-03', amount: '8400.00' }, { month: '2026-04', amount: '3600.00' }], uncovered: '0.00', reasons: [{ code: 'plan.priority', params: { score: 61 } }, { code: 'plan.savingNeeded', params: { month: '2026-04' } }], alternatives: [],
  classification: 'IMPORTANT', decision: 'SUGGESTED', isLocked: false, isUserMonth: false, monthlyLimit: null,
};
const plan: PurchasePlanDto = {
  id: uuid(8), generatedAt: '2026-03-10T10:00:00Z', currency: 'EGP', isStale: false, items: [plannedItem],
  months: [{ month: '2026-03', capacity: '9000.00', allocated: '8400.00', left: '600.00', purchases: '0.00' }, { month: '2026-04', capacity: '3600.00', allocated: '3600.00', left: '0.00', purchases: '12000.00' }],
};
const position: OverviewDto['position'] = {
  currency: 'EGP', asOf: '2026-03-10', actualBalance: '16500.00', spendableBalance: '16500.00', heldSavings: '0.00', income: { received: '0.00', confirmedUpcoming: '15000.00', expectedUpcoming: '0.00', total: '15000.00' },
  obligations: { essentialUnpaid: '4000.00', otherUnpaid: '0.00', overdue: '0.00' }, plannedPurchases: '0.00', projectedEndOfMonth: '27500.00',
  safeToSpend: { amount: '9729.03', shortfall: '0.00', protectedUntil: '2026-03-31', breakdown: { spendableFunds: '16500.00', essentialObligations: '770.97', otherObligations: '0.00', reserveRequired: '6000.00', reserveCoveredBySavings: '0.00', reserveFromSpendable: '6000.00', goalEarmarks: '0.00', savingsCommitments: '0.00', committedPurchases: '0.00' } },
};
const overview: OverviewDto = {
  position, health: [], month: { income: '15000.00', expenses: '3200.00', essential: '3000.00', discretionary: '200.00', budgeted: '11700.00', budgetRemaining: '-50.00' }, categories: [{ category: food, amount: '3200.00' }], upcoming: [], goals: [], nextPurchases: [plannedItem],
  recommendation: { code: 'advice.start', params: {}, action: null, itemName: null }, insights: [], forecast: [], excludedCurrencies: [],
};
const profile = { currency: 'EGP', incomeStability: 'STABLE', reserveMode: 'FIXED', reserveValue: '6000.00', allocationPercent: 80, completeness: { percent: 80, missing: ['goal'] } };

describe('dashboard', () => {
  it('shows the engine’s figures and explains safe-to-spend', async () => {
    mockApi({ '/financial-overview': overview, '/financial-profile': profile });
    renderApp(<Dashboard />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(await screen.findByText(/9,729\.03/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'How it is worked out' }));
    expect(screen.getByText('Emergency reserve')).toBeInTheDocument();
    expect(screen.queryByText('Purchases you accepted')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Create a goal' })[0]).toHaveAttribute('href', '/goals');
  });
  it('offers a retry when loading fails', async () => {
    mockApi({}, { '/financial-overview': { status: 403, body: { code: 'FORBIDDEN', message: 'no' } } });
    renderApp(<Dashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot do that.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
  it('renders in Arabic with Arabic formatting', async () => {
    mockApi({ '/financial-overview': overview, '/financial-profile': profile });
    renderApp(<Dashboard />, 'ar');
    expect(await screen.findByRole('heading', { name: 'آمن للإنفاق' })).toBeInTheDocument();
    expect(screen.getByText(/٩٬٧٢٩/)).toBeInTheDocument();
  });
});

describe('transaction form', () => {
  it('validates, then sends a plain decimal amount with an idempotency key', async () => {
    const calls = mockApi();
    const done = vi.fn();
    renderApp(<TransactionForm onDone={done} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Save transaction' }));
    expect(await screen.findAllByText('This field is required.')).toHaveLength(2);
    expect(calls).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Amount'), '1,250.50');
    await userEvent.selectOptions(screen.getByLabelText('Category'), food.id);
    await userEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/transactions', body: { type: 'EXPENSE', amount: '1250.50', categoryId: food.id, accountId: bank.id, date: me.today, description: '' } });
    expect(calls[0]?.headers['idempotency-key']).toMatch(/^[\w-]{8,100}$/);
  });
  it('reuses the key when a failed save is retried', async () => {
    const calls = mockApi({}, { '/transactions': { status: 500, body: { code: 'INTERNAL', message: 'x' } } });
    renderApp(<TransactionForm onDone={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText('Amount'), '10');
    await userEvent.selectOptions(screen.getByLabelText('Category'), food.id);
    const save = screen.getByRole('button', { name: 'Save transaction' });
    await userEvent.click(save);
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]?.headers['idempotency-key']).toBe(calls[1]?.headers['idempotency-key']);
  });
  it('reports validation in Arabic', async () => {
    mockApi();
    renderApp(<TransactionForm onDone={vi.fn()} />, 'ar');
    await userEvent.click(await screen.findByRole('button', { name: 'حفظ المعاملة' }));
    expect((await screen.findAllByText('هذا الحقل مطلوب.')).length).toBeGreaterThan(0);
  });
});

describe('login', () => {
  it('explains a rejected sign-in without trying to refresh the session', async () => {
    const calls = mockApi({}, { '/auth/login': { status: 401, body: { code: 'INVALID_CREDENTIALS', message: 'x' } } });
    renderApp(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email'), 'mona@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('The email or password is incorrect.')).toBeInTheDocument();
    expect(calls.map((c) => c.path)).toEqual(['/auth/login']);
  });
});

describe('planning', () => {
  const item: WishlistItemDto = {
    id: uuid(9), name: 'Clothes', description: null, price: '1500.00', currency: 'EGP', category: null, classification: 'ESSENTIAL', necessity: 50, urgency: 50, personalImportance: 50, postponementImpact: 30, priorityOverride: null, neededBy: null,
    monthlyPriceChangePercent: 0, productUrl: null, imageUrl: null, notes: null, status: 'PLANNED', linkedGoalId: null, plannedMonth: '2026-04', purchase: null, updatedAt: '2026-03-10T10:00:00Z',
    evaluation: {
      itemId: uuid(9), name: 'Clothes', price: '1500.00', alreadySaved: '0.00', remaining: '1500.00', priority: { score: 50, isOverridden: false, parts: [] }, affordability: 'AFFORDABLE_NOW', feasibility: 100, action: 'BUY_NOW', suggestedMonth: '2026-03', suggestedDate: '2026-03-10', monthsOfSaving: 0, fundingSchedule: [],
      reasons: [{ code: 'reason.fitsSafeToSpend', params: { amount: '1500.00', safe: '9729.03' } }], constraints: [], impact: { safeToSpendBefore: '9729.03', safeToSpendAfter: '8229.03', balanceAfter: '15000.00', projectedEndOfMonthAfter: '26000.00', shareOfSafeToSpend: 0.15 }, affordableBudget: '9729.03',
    },
  };
  it('does not say “Buy now” for an item the plan funds later', async () => {
    mockApi({ '/wishlist?view=all': [item] });
    renderApp(<WishlistPage />);
    expect(await screen.findByText('Planned for April 2026')).toBeInTheDocument();
    expect(screen.queryByText('Buy now')).not.toBeInTheDocument();
  });
  it('shows an empty wishlist with a way forward', async () => {
    mockApi({ '/wishlist?view=all': [] });
    renderApp(<WishlistPage />);
    expect(await screen.findByText('Your wishlist is empty')).toBeInTheDocument();
  });
  it('sends the user’s decision on a planned item', async () => {
    const calls = mockApi({ '/purchase-plans/current': { plan } });
    renderApp(<PlanPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(calls).toEqual([expect.objectContaining({ method: 'PATCH', path: `/purchase-plans/${plan.id}/items/${plannedItem.id}`, body: { decision: 'ACCEPTED' } })]));
  });
  it('runs a scenario and compares it with today', async () => {
    const side = (end: string, safe: string) => ({ position: { ...position, safeToSpend: { ...position.safeToSpend, amount: safe } }, goals: [], plan: { items: [], months: [] }, months: [{ month: '2026-03', income: '0', obligations: '0', purchases: '0', endBalance: end, safetyMargin: '0' }] });
    const simulation: SimulationDto = { id: uuid(7), name: 'Buy a bike', createdAt: '2026-03-10T10:00:00Z', currency: 'EGP', adjustments: [], outcome: { baseline: side('27500.00', '9729.03'), simulated: side('17500.00', '0.00'), difference: { safeToSpend: '-9729.03', projectedEndOfMonth: '-10000.00', balanceAtHorizon: '-10000.00', lowestBalance: '-10000.00' }, planChanges: [], goalChanges: [], risks: [{ code: 'risk.safeToSpendGone', params: {} }] } };
    const calls = mockApi({ '/simulations': [simulation], 'POST /simulations': simulation, '/wishlist?view=all': [] });
    renderApp(<SimulatorPage />);
    await userEvent.type(await screen.findByLabelText('What is it?'), 'Bike');
    await userEvent.type(screen.getByLabelText('Amount'), '10000');
    await userEvent.click(screen.getByRole('button', { name: 'Add change' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Run scenario' }));
    await waitFor(() => expect(calls[0]).toMatchObject({ path: '/simulations', body: { adjustments: [{ type: 'PURCHASE', name: 'Bike', amount: '10000', monthOffset: 0 }] } }));
    const row = await screen.findByRole('row', { name: /Safe to spend/ });
    expect(within(row).getByText(/9,729\.03/, { selector: 'td:nth-of-type(1) .money' })).toBeInTheDocument();
    expect(screen.getByText('You would have nothing left that is safe to spend.')).toBeInTheDocument();
  });
});

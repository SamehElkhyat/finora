import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { addDays, addMonths, monthOf } from '@finora/financial-domain';
import { PrismaService } from '../src/core/prisma.service.js';
import { MaintenanceService } from '../src/modules/jobs/jobs.module.js';
import { Client, PASSWORD, startApp, today, type FakeLlm, type FakeMail } from './harness.js';

let ctx: Awaited<ReturnType<typeof startApp>>;
let llm: FakeLlm;
let mail: FakeMail;
const client = (): Client => ctx.client();
beforeAll(async () => { ctx = await startApp(); ({ llm, mail } = ctx); });
afterAll(async () => { await ctx.app.close(); });

const wish = { name: 'Phone', price: '12000', classification: 'IMPORTANT', necessity: 80, urgency: 80, personalImportance: 80, postponementImpact: 80 };
const month = monthOf(today);

describe('authentication', () => {
  it('registers with HttpOnly cookies and exposes no secrets', async () => {
    const c = client();
    const response = await c.post('/auth/register', { fullName: 'A', email: `cookies-${Date.now()}@example.com`, password: PASSWORD }).expect(204);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies).toHaveLength(3);
    for (const cookie of cookies) expect(cookie).toMatch(/HttpOnly.*SameSite=Lax/);
    const me = await c.get('/users/me').expect(200);
    expect(JSON.stringify(me.body)).not.toMatch(/password|hash|token/i);
  });
  it('validates input with translation keys', async () => {
    const { body } = await client().post('/auth/register', { fullName: '', email: 'nope', password: 'short' }).expect(400);
    expect(body).toMatchObject({ code: 'VALIDATION_FAILED', fields: { fullName: 'required', email: 'email', password: 'password' } });
  });
  it('rejects duplicates and wrong credentials alike for known and unknown emails', async () => {
    const email = await client().register();
    expect((await client().post('/auth/register', { fullName: 'B', email: email.toUpperCase(), password: PASSWORD }).expect(409)).body.code).toBe('EMAIL_TAKEN');
    const known = await client().post('/auth/login', { email, password: 'wrong-password-1' }).expect(401);
    const unknown = await client().post('/auth/login', { email: 'nobody@example.com', password: 'wrong-password-1' }).expect(401);
    expect(known.body.code).toBe(unknown.body.code);
  });
  it('requires a session and the CSRF header', async () => {
    await client().get('/accounts').expect(401);
    const c = client();
    await c.register();
    await c.agent.post('/api/v1/accounts').send({ name: 'X', type: 'CASH', currency: 'EGP' }).expect(403);
    await c.post('/accounts', { name: 'X', type: 'CASH', currency: 'EGP' }, { origin: 'https://evil.example' }).expect(403);
  });
  it('rotates refresh tokens, tolerates parallel tabs and revokes stolen tokens', async () => {
    const c = client();
    const email = await c.register();
    const first = await client().post('/auth/login', { email, password: PASSWORD });
    const old = (first.headers['set-cookie'] as unknown as string[]).find((s) => s.startsWith('finora_refresh'))!.split(';')[0]!;
    const rotated = await client().post('/auth/refresh', {}, { cookie: old }).expect(204);
    const fresh = (rotated.headers['set-cookie'] as unknown as string[]).find((s) => s.startsWith('finora_refresh'))!.split(';')[0]!;
    expect(fresh).not.toBe(old);
    await client().post('/auth/refresh', {}, { cookie: old }).expect(204); // within the grace period
    await ctx.app.get(PrismaService).session.updateMany({ data: { rotatedAt: new Date(Date.now() - 60_000) }, where: { user: { email } } });
    await client().post('/auth/refresh', {}, { cookie: old }).expect(401);
    await client().post('/auth/refresh', {}, { cookie: fresh }).expect(401); // the whole session is gone
  });
  it('logs out and revokes sessions immediately', async () => {
    const [a, b] = [client(), client()];
    const email = await a.register();
    await b.post('/auth/login', { email, password: PASSWORD }).expect(204);
    const other = ((await a.get('/auth/sessions')).body as { id: string; isCurrent: boolean }[]).find((s) => !s.isCurrent)!;
    await a.del(`/auth/sessions/${other.id}`).expect(204);
    await b.get('/users/me').expect(401);
    await a.post('/auth/logout').expect(204);
    await a.get('/users/me').expect(401);
  });
  it('resets a password once and signs out every device', async () => {
    const c = client();
    const email = await c.register();
    await client().post('/auth/forgot-password', { email: 'nobody@example.com' }).expect(204);
    await client().post('/auth/forgot-password', { email }).expect(204);
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    const { token } = mail.sent.find((m) => m.kind === 'reset' && m.to === email)!;
    await client().post('/auth/reset-password', { token, password: 'brand-new-pass-2' }).expect(204);
    expect((await client().post('/auth/reset-password', { token, password: 'brand-new-pass-3' }).expect(400)).body.code).toBe('TOKEN_INVALID');
    await c.get('/users/me').expect(401);
    await client().post('/auth/login', { email, password: 'brand-new-pass-2' }).expect(204);
  });
  it('verifies email', async () => {
    const c = client();
    const email = await c.register();
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    await client().post('/auth/verify-email', { token: mail.sent.find((m) => m.kind === 'verify' && m.to === email)!.token }).expect(204);
    expect((await c.get('/users/me')).body.emailVerified).toBe(true);
  });
});

describe('isolation between users', () => {
  it('hides every kind of record from other users', async () => {
    const [owner, intruder] = [client(), client()];
    await owner.onboarded({ goal: { name: 'G', targetAmount: '100' } });
    await intruder.onboarded();
    const food = await owner.category('food');
    const account = await owner.account();
    const tx = (await owner.spend('10')).body.id as string;
    const item = (await owner.post('/wishlist', wish)).body.id as string;
    const rule = (await owner.post('/recurring-expenses', { name: 'R', amount: '10', categoryId: food.id, startDate: today })).body.id as string;
    const obligation = ((await owner.get('/obligations')).body as { id: string }[])[0]!.id;
    const goal = ((await owner.get('/savings-goals')).body as { id: string }[])[0]!.id;
    const plan = (await owner.post('/purchase-plans/generate')).body as { id: string; items: { id: string }[] };
    const simulation = (await owner.post('/simulations', { name: 'S', adjustments: [{ type: 'EXTRA_SAVING', monthlyAmount: '1' }] })).body.id as string;
    const conversation = (await owner.post('/ai-advisor/conversations')).body.id as string;
    const attempts = [
      intruder.get(`/transactions/${tx}`), intruder.del(`/transactions/${tx}`), intruder.patch(`/transactions/${tx}`, { notes: 'x' }), intruder.post(`/transactions/${tx}/refund`, { amount: '1', date: today }),
      intruder.get(`/wishlist/${item}`), intruder.patch(`/wishlist/${item}`, { name: 'x' }), intruder.del(`/wishlist/${item}`), intruder.post('/financial-engine/evaluate-purchase', { wishlistItemId: item }),
      intruder.patch(`/recurring-expenses/${rule}`, { name: 'x' }), intruder.del(`/recurring-expenses/${rule}`),
      intruder.post(`/obligations/${obligation}/pay`, { accountId: (await intruder.account()).id, amount: '1', date: today }), intruder.post(`/obligations/${obligation}/skip`),
      intruder.post(`/savings-goals/${goal}/contributions`, { amount: '1', date: today }), intruder.get(`/savings-goals/${goal}/contributions`), intruder.del(`/savings-goals/${goal}`),
      intruder.post(`/purchase-plans/${plan.id}/recalculate`), intruder.patch(`/purchase-plans/${plan.id}/items/${plan.items[0]!.id}`, { decision: 'REJECTED' }),
      intruder.get(`/simulations/${simulation}`), intruder.get(`/ai-advisor/conversations/${conversation}`), intruder.post(`/ai-advisor/conversations/${conversation}/messages`, { content: 'hi' }),
      intruder.patch(`/accounts/${account.id}`, { name: 'x' }), intruder.del(`/accounts/${account.id}`),
      intruder.post('/transactions', { type: 'EXPENSE', amount: '1', accountId: account.id, categoryId: (await intruder.category('food')).id, date: today }),
      intruder.post('/transactions', { type: 'EXPENSE', amount: '1', accountId: (await intruder.account()).id, categoryId: food.id, date: today }),
      intruder.post('/simulations', { name: 'S', adjustments: [{ type: 'PURCHASE', name: 'x', amount: '1', wishlistItemId: item }] }),
      intruder.put('/budgets', { month, lines: [{ categoryId: food.id, amount: '5' }] }),
    ];
    for (const attempt of attempts) expect((await attempt).status).toBe(404);
    expect((await intruder.get('/transactions')).body.total).toBe(0);
    expect((await owner.account()).balance).toBe('14990.00');
  });
});

describe('ledger', () => {
  it('keeps transfers out of income and expenses', async () => {
    const c = client();
    await c.onboarded({ savingsBalance: '100' });
    const [bank, savings] = [await c.account('BANK'), await c.account('SAVINGS')];
    await c.post('/transactions', { type: 'TRANSFER', amount: '500', accountId: bank.id, toAccountId: savings.id, date: today }).expect(201);
    expect((await c.account('BANK')).balance).toBe('14500.00');
    expect((await c.account('SAVINGS')).balance).toBe('600.00');
    expect((await c.get('/financial-overview')).body.month).toMatchObject({ income: '0.00', expenses: '0.00' });
    expect((await c.post('/transactions', { type: 'TRANSFER', amount: '5', accountId: bank.id, toAccountId: bank.id, date: today })).body.code).toBe('SAME_ACCOUNT');
    const usd = (await c.post('/accounts', { name: 'USD', type: 'BANK', currency: 'USD', openingBalance: '10' })).body.id as string;
    expect((await c.post('/transactions', { type: 'TRANSFER', amount: '5', accountId: bank.id, toAccountId: usd, date: today })).body.code).toBe('CURRENCY_MISMATCH');
    expect((await c.get('/financial-overview')).body).toMatchObject({ excludedCurrencies: ['USD'], position: { actualBalance: '15100.00' } });
  });
  it('offsets an expense with refunds, up to its amount', async () => {
    const c = client();
    await c.onboarded();
    const id = (await c.spend('300.50')).body.id as string;
    await c.post(`/transactions/${id}/refund`, { amount: '100.25', date: today }).expect(201);
    expect((await c.get('/financial-overview')).body.month.expenses).toBe('200.25');
    expect((await c.post(`/transactions/${id}/refund`, { amount: '200.26', date: today })).body.code).toBe('REFUND_EXCEEDS_ORIGINAL');
    expect((await c.del(`/transactions/${id}`)).body.code).toBe('LINKED_TRANSACTION');
    expect((await c.account()).balance).toBe('14799.75');
  });
  it('records a repeated or simultaneous request once', async () => {
    const c = client();
    await c.onboarded();
    const headers = { 'idempotency-key': 'same-key-123' };
    const results = await Promise.all([c.spend('50', 'dining', headers), c.spend('50', 'dining', headers), c.spend('50', 'dining', headers)]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect((await c.account()).balance).toBe('14950.00');
  });
  it('rejects future dates, bad amounts and voids without losing history', async () => {
    const c = client();
    await c.onboarded();
    const base = { type: 'EXPENSE', categoryId: (await c.category('food')).id, accountId: (await c.account()).id };
    expect((await c.post('/transactions', { ...base, amount: '1', date: addDays(today, 1) }).expect(400)).body.fields).toEqual({ date: 'dateFuture' });
    for (const amount of ['-5', '0', '1.234', '1e5', 'abc']) await c.post('/transactions', { ...base, amount, date: today }).expect(400);
    const id = (await c.post('/transactions', { ...base, amount: '40', date: today })).body.id as string;
    await c.del(`/transactions/${id}`).expect(204);
    expect((await c.account()).balance).toBe('15000.00');
    expect(await ctx.app.get(PrismaService).transaction.count({ where: { id } })).toBe(1);
  });
  it('paginates, filters and searches', async () => {
    const c = client();
    await c.onboarded();
    for (const [amount, key] of [['10', 'food'], ['20', 'food'], ['30', 'dining']] as const) await c.spend(amount, key);
    const page = (await c.get('/transactions?pageSize=2&sort=amount&order=asc')).body;
    expect(page).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(page.items.map((t: { amount: string }) => t.amount)).toEqual(['10.00', '20.00']);
    expect((await c.get(`/transactions?categoryId=${(await c.category('dining')).id}`)).body.total).toBe(1);
    expect((await c.get('/transactions?search=groceries')).body.total).toBe(2);
    await c.get('/transactions?pageSize=1000').expect(400);
  });
  it('keeps past reports unchanged when a category or rule changes', async () => {
    const c = client();
    await c.onboarded();
    const dining = await c.category('dining');
    await c.spend('75');
    const before = (await c.get(`/reports?from=${month}&to=${month}`)).body.months;
    await c.patch(`/categories/${dining.id}`, { isEssential: true }).expect(204);
    expect((await c.get(`/reports?from=${month}&to=${month}`)).body.months).toEqual(before);
  });
});

describe('obligations and income', () => {
  const later = addDays(today, 3);
  it('protects a bill once, before and after it is paid', async () => {
    const c = client();
    await c.onboarded({ expenses: [{ name: 'Rent', amount: '4000', categoryKey: 'rent', tracking: 'BILL', nextDate: later }] });
    const safeBefore = Number(await c.safe());
    const pending = (await c.get('/obligations?status=PENDING')).body as { id: string; dueDate: string }[];
    const rent = pending.find((o) => o.dueDate === later)!;
    const pay = { accountId: (await c.account()).id, amount: '4000', date: today };
    await c.post(`/obligations/${rent.id}/pay`, pay).expect(201);
    expect(Number(await c.safe())).toBe(safeBefore);
    expect((await c.post(`/obligations/${rent.id}/pay`, pay).expect(409)).body.code).toBe('ALREADY_SETTLED');
    const paymentId = (await c.get('/transactions')).body.items[0].id as string;
    await c.del(`/transactions/${paymentId}`).expect(204);
    expect((await c.get('/obligations?status=PENDING')).body).toHaveLength(pending.length);
    expect(Number(await c.safe())).toBe(safeBefore);
  });
  it('supports partial payment', async () => {
    const c = client();
    await c.onboarded();
    const id = (await c.post('/obligations', { name: 'Doctor', amount: '900', dueDate: today, categoryId: (await c.category('medical')).id })).body.id as string;
    const accountId = (await c.account()).id;
    await c.post(`/obligations/${id}/pay`, { accountId, amount: '400', date: today, settles: false }).expect(201);
    expect(await c.safe()).toBe('14100.00');
    await c.post(`/obligations/${id}/pay`, { accountId, amount: '500', date: today, settles: false }).expect(201);
    expect((await c.get('/obligations?status=PAID')).body[0]).toMatchObject({ paidAmount: '900.00', status: 'PAID' });
  });
  it('lets everyday spending use up its envelope', async () => {
    const c = client();
    await c.onboarded({ expenses: [{ name: 'Food', amount: '3000', categoryKey: 'food', tracking: 'ENVELOPE', nextDate: today }] });
    const before = await c.safe();
    await c.spend('20', 'food');
    expect(await c.safe()).toBe(before);
    await c.spend('20', 'dining');
    expect(Number(before) - Number(await c.safe())).toBe(20);
  });
  it('changes future bills only, and a partial update keeps other fields', async () => {
    const c = client();
    await c.onboarded();
    const categoryId = (await c.category('internet')).id;
    const { id } = (await c.post('/recurring-expenses', { name: 'Net', amount: '300', categoryId, startDate: today, frequency: 'WEEKLY', isEssential: false, priority: 1 })).body as { id: string };
    const first = ((await c.get('/obligations')).body as { id: string }[])[0]!;
    await c.post(`/obligations/${first.id}/pay`, { accountId: (await c.account()).id, amount: '300', date: today }).expect(201);
    await c.patch(`/recurring-expenses/${id}`, { amount: '350' }).expect(204);
    const all = (await c.get('/obligations')).body as { amount: string; status: string }[];
    expect(all.filter((o) => o.status === 'PAID').map((o) => o.amount)).toEqual(['300.00']);
    expect(new Set(all.filter((o) => o.status === 'PENDING').map((o) => o.amount))).toEqual(new Set(['350.00']));
    expect((await c.get('/recurring-expenses')).body[0]).toMatchObject({ isEssential: false, priority: 1, frequency: 'WEEKLY' });
  });
  it('receives a payday once', async () => {
    const c = client();
    await c.onboarded({ salary: { amount: '15000', nextDate: today } });
    const source = (await c.get('/income')).body[0] as { id: string; nextDate: string };
    expect(source.nextDate).toBe(today);
    const body = { occurrenceDate: today, accountId: (await c.account()).id, amount: '14800', date: today };
    await c.post(`/income/${source.id}/receive`, body).expect(201);
    expect((await c.post(`/income/${source.id}/receive`, body).expect(409)).body.code).toBe('ALREADY_RECEIVED');
    const { position } = (await c.get('/financial-overview')).body;
    expect(position.income).toMatchObject({ received: '14800.00', confirmedUpcoming: '0.00' });
    expect(position.actualBalance).toBe('29800.00');
  });
});

describe('wishlist, plans and goals', () => {
  it('evaluates, plans and honours user decisions', async () => {
    const c = client();
    await c.onboarded({ salary: { amount: '15000', nextDate: addDays(today, 20) }, expenses: [{ name: 'All', amount: '10000', categoryKey: 'rent', tracking: 'BILL', nextDate: addDays(today, 5) }] });
    const phone = (await c.post('/wishlist', wish)).body.id as string;
    await c.post('/wishlist', { ...wish, name: 'Headphones', price: '2000', classification: 'LUXURY', necessity: 10, urgency: 10 });
    const evaluation = (await c.post('/financial-engine/evaluate-purchase', { wishlistItemId: phone })).body;
    expect(evaluation.action).not.toBe('BUY_NOW');
    expect(evaluation.reasons.length).toBeGreaterThan(0);

    const plan = (await c.post('/purchase-plans/generate').expect(201)).body;
    const item = plan.items.find((i: { itemId: string }) => i.itemId === phone);
    expect(item).toMatchObject({ status: 'SCHEDULED' });
    expect(item.expectedDate > today).toBe(true);
    const pinned = addMonths(month, 6);
    const moved = (await c.patch(`/purchase-plans/${plan.id}/items/${item.id}`, { month: pinned, isLocked: true }).expect(200)).body;
    expect(moved.items.find((i: { itemId: string }) => i.itemId === phone)).toMatchObject({ month: pinned, isLocked: true, isUserMonth: true });

    await c.spend('4000');
    expect((await c.get('/purchase-plans/current')).body.plan.isStale).toBe(true);
    const again = (await c.post(`/purchase-plans/${plan.id}/recalculate`).expect(200)).body;
    expect(again.isStale).toBe(false);
    expect(again.items.find((i: { itemId: string }) => i.itemId === phone).month).toBe(pinned);
    const renewed = (await c.post('/purchase-plans/generate')).body;
    expect(renewed.id).not.toBe(plan.id);
    expect(renewed.items.find((i: { itemId: string }) => i.itemId === phone)).toMatchObject({ month: pinned, isLocked: true });
    const reset = (await c.patch(`/purchase-plans/${renewed.id}/items/${renewed.items.find((i: { itemId: string }) => i.itemId === phone).id}`, { decision: 'SUGGESTED' })).body;
    expect(reset.items.find((i: { itemId: string }) => i.itemId === phone).month < pinned).toBe(true);
    await c.patch(`/purchase-plans/${renewed.id}/items/${renewed.items[0].id}`, { month: '2020-01' }).expect(400);
  });
  it('buys an item, spends its goal and undoes it cleanly', async () => {
    const c = client();
    await c.onboarded();
    const id = (await c.post('/wishlist', { ...wish, price: '5000' })).body.id as string;
    const goal = (await c.post('/savings-goals', { name: 'Phone', targetAmount: '5000', wishlistItemId: id })).body.id as string;
    await c.post(`/savings-goals/${goal}/contributions`, { amount: '2000', date: today }).expect(204);
    expect(await c.safe()).toBe('13000.00');
    expect((await c.get(`/wishlist/${id}`)).body.evaluation).toMatchObject({ alreadySaved: '2000.00', remaining: '3000.00' });
    const tx = (await c.post(`/wishlist/${id}/purchase`, { accountId: (await c.account()).id, amount: '4800', date: today, categoryId: (await c.category('electronics')).id }).expect(201)).body;
    expect(tx.source).toBe('PURCHASE');
    expect(await c.safe()).toBe('10200.00');
    expect((await c.get('/wishlist?view=purchased')).body[0]).toMatchObject({ status: 'PURCHASED', purchase: { amount: '4800.00' } });
    expect((await c.get(`/reports?from=${month}&to=${month}`)).body.purchases[0]).toMatchObject({ planned: '5000.00', actual: '4800.00' });
    await c.del(`/transactions/${tx.id}`).expect(204);
    expect(await c.safe()).toBe('13000.00');
  });
  it('limits withdrawals and does not double a contribution', async () => {
    const c = client();
    await c.onboarded();
    const goal = (await c.post('/savings-goals', { name: 'Trip', targetAmount: '1000' })).body.id as string;
    const key = { 'idempotency-key': 'contribution-1' };
    await Promise.all([1, 2].map(() => c.post(`/savings-goals/${goal}/contributions`, { amount: '1000', date: today }, key).expect(204)));
    expect((await c.get('/savings-goals')).body[0]).toMatchObject({ savedAmount: '1000.00', status: 'COMPLETED' });
    expect((await c.post(`/savings-goals/${goal}/contributions`, { amount: '-1500', date: today })).body.code).toBe('WITHDRAWAL_EXCEEDS_SAVED');
    await c.post(`/savings-goals/${goal}/contributions`, { amount: '-400', date: today }).expect(204);
    expect((await c.get('/savings-goals')).body[0]).toMatchObject({ savedAmount: '600.00', status: 'ACTIVE' });
  });
  it('rejects unsafe links', async () => {
    const c = client();
    await c.onboarded();
    await c.post('/wishlist', { ...wish, productUrl: 'javascript:alert(1)' }).expect(400);
  });
});

describe('simulations', () => {
  it('never changes real records', async () => {
    const c = client();
    await c.onboarded();
    const counts = () => { const p = ctx.app.get(PrismaService); return Promise.all([p.transaction.count(), p.financialObligation.count(), p.wishlistItem.count(), p.savingsGoal.count(), p.financialAccount.count()]); };
    const [before, safe] = [await counts(), await c.safe()];
    const { body } = await c.post('/simulations', { name: 'Buy now', adjustments: [{ type: 'PURCHASE', name: 'Phone', amount: '20000', monthOffset: 0 }, { type: 'INCOME_CHANGE', monthlyDelta: '-100' }] }).expect(201);
    expect(body.outcome.risks.map((r: { code: string }) => r.code)).toContain('risk.negativeBalance');
    expect(await counts()).toEqual(before);
    expect(await c.safe()).toBe(safe);
    expect((await c.get(`/simulations/${body.id}`)).body.outcome).toEqual(body.outcome);
  });
});

describe('advisor', () => {
  const answer = (over: object = {}) => ({ message: 'You have 15000 available.', recommendationType: 'SAVE', confidence: 0.8, reasoning: [], suggestedActions: [], warnings: [], ...over });
  const ask = async (c: Client, content: string) => {
    const { id } = (await c.post('/ai-advisor/conversations')).body as { id: string };
    return (await c.post(`/ai-advisor/conversations/${id}/messages`, { content }).expect(201)).body;
  };
  it('answers from the engine without a provider, in the user’s language', async () => {
    llm.isConfigured = false;
    const c = client();
    await c.onboarded();
    await c.post('/wishlist', { ...wish, price: '20000' });
    const reply = await ask(c, 'Can I afford the phone?');
    expect(reply).toMatchObject({ source: 'RULES', response: { recommendationType: 'RECONSIDER', financialImpact: { currentBalance: 15000, safeToSpend: 15000 } } });
    expect((await ask(c, 'Can I buy something for 500?')).response.recommendationType).toBe('BUY');
    await c.patch('/users/me/preferences', { locale: 'ar' });
    expect((await ask(c, 'ماذا أشتري هذا الشهر؟')).content).toMatch(/[\u0600-\u06FF]/);
  });
  it('uses a valid model answer but supplies balances itself', async () => {
    llm.isConfigured = true;
    const c = client();
    const email = await c.onboarded();
    let seen = '';
    llm.script = async (r) => { seen = JSON.stringify(r); await r.runTool('getSafeToSpend', {}); return answer({ financialImpact: { currentBalance: 1 } }); };
    const reply = await ask(c, 'How am I doing?');
    expect(reply).toMatchObject({ source: 'AI', response: { financialImpact: { currentBalance: 15000 } } });
    expect(seen).not.toContain(email);
    expect(seen).not.toContain('Test User');
  });
  it('falls back when the model fails, breaks the schema or invents an amount', async () => {
    llm.isConfigured = true;
    const c = client();
    await c.onboarded();
    for (const script of [() => Promise.reject(new Error('down')), () => Promise.resolve({ nope: true }), () => Promise.resolve(answer({ message: 'You have 48,750 available.' })), () => Promise.resolve(answer({ message: 'لديك ٤٨٬٧٥٠ جنيه' }))]) {
      llm.script = script;
      const reply = await ask(c, 'How am I doing?');
      expect(reply.source).toBe('RULES');
      expect(reply.content).not.toMatch(/48,750|٤٨/);
    }
  });
  it('writes only after the user confirms a draft, and only once', async () => {
    llm.isConfigured = true;
    const c = client();
    await c.onboarded();
    llm.script = async (r) => { await r.runTool('createPurchaseDraft', { name: 'Desk', price: '900', classification: 'IMPORTANT' }); return answer({ message: 'Confirm it in the app.' }); };
    const { draft } = await ask(c, 'Add a desk for 900');
    expect(draft).toMatchObject({ status: 'PENDING', name: 'Desk', price: '900.00' });
    expect((await c.get('/wishlist')).body).toHaveLength(0);
    const other = client();
    await other.onboarded();
    await other.post(`/ai-advisor/drafts/${draft.id}/confirm`).expect(404);
    await c.post(`/ai-advisor/drafts/${draft.id}/confirm`).expect(201);
    await c.post(`/ai-advisor/drafts/${draft.id}/confirm`).expect(404);
    expect((await c.get('/wishlist')).body).toHaveLength(1);
  });
  it('refuses unknown tools, invalid input and other users’ items', async () => {
    llm.isConfigured = true;
    const [c, other] = [client(), client()];
    await c.onboarded();
    await other.onboarded();
    const foreign = (await other.post('/wishlist', wish)).body.id as string;
    const errors: string[] = [];
    llm.script = async (r) => {
      for (const [name, input] of [['deleteEverything', {}], ['evaluatePurchase', { wishlistItemId: foreign, name: 'x', price: null }], ['evaluatePurchase', { wishlistItemId: null, name: 'x', price: null }], ['createPurchaseDraft', { name: 'x', price: '-1', classification: 'LUXURY' }]] as const) {
        await r.runTool(name, input).catch((e: Error) => errors.push(e.message));
      }
      return answer();
    };
    expect((await ask(c, 'hello')).draft).toBeNull();
    expect(errors).toHaveLength(4);
  });
  it('respects the setting that turns AI off', async () => {
    llm.isConfigured = true;
    let called = false;
    llm.script = () => { called = true; return Promise.resolve(answer()); };
    const c = client();
    await c.onboarded();
    await c.patch('/users/me/preferences', { aiEnabled: false }).expect(200);
    expect((await ask(c, 'hello')).source).toBe('RULES');
    expect(called).toBe(false);
  });
});

describe('insights, notifications, budgets and maintenance', () => {
  it('reports each finding once and honours preferences', async () => {
    const [c, muted] = [client(), client()];
    for (const user of [c, muted]) await user.register();
    await muted.patch('/users/me/preferences', { mutedNotifications: ['UPCOMING_OBLIGATION'] });
    for (const user of [c, muted]) {
      await user.post('/financial-profile/onboarding', { bankBalance: '15000', expenses: [{ name: 'Rent', amount: '400', categoryKey: 'rent', tracking: 'BILL', nextDate: addDays(today, 2) }] }).expect(204);
      await user.get('/insights').expect(200);
      await user.get('/insights').expect(200);
    }
    const { items, unread } = (await c.get('/notifications')).body;
    expect(items.filter((n: { code: string }) => n.code === 'insight.obligationDue')).toHaveLength(1);
    expect(unread).toBe(items.length);
    expect((await muted.get('/notifications')).body.items.some((n: { type: string }) => n.type === 'UPCOMING_OBLIGATION')).toBe(false);
    await c.post('/notifications/read-all').expect(204);
    expect((await c.get('/notifications')).body.unread).toBe(0);
  });
  it('tracks budgets against actual spending', async () => {
    const c = client();
    await c.onboarded();
    const dining = await c.category('dining');
    await c.put('/budgets', { month, lines: [{ categoryId: dining.id, amount: '100' }] }).expect(200);
    await c.spend('120');
    expect((await c.get('/budgets')).body).toMatchObject({ lines: [{ amount: '100.00', spent: '120.00' }], totals: { discretionaryBudgeted: '100.00' } });
    expect((await c.get('/insights')).body.map((i: { code: string }) => i.code)).toEqual(expect.arrayContaining(['insight.discretionaryOver', 'insight.categoryOver']));
  });
  it('runs maintenance repeatedly without duplicating anything', async () => {
    const c = client();
    await c.onboarded();
    const job = ctx.app.get(MaintenanceService);
    expect((await job.runAll()).failed).toBe(0);
    const { id: userId } = (await c.get('/users/me')).body;
    const count = () => ctx.app.get(PrismaService).financialSnapshot.count({ where: { userId } });
    expect(await count()).toBe(1);
    await job.runAll();
    expect(await count()).toBe(1);
  });
});

describe('profile and account data', () => {
  it('onboards once and reports completeness', async () => {
    const c = client();
    await c.onboarded({ salary: { amount: '100', nextDate: today } });
    expect((await c.post('/financial-profile/onboarding', {}).expect(409)).body.code).toBe('ALREADY_ONBOARDED');
    expect((await c.get('/financial-profile')).body.completeness.missing).toEqual(['expenses', 'reserve', 'goal', 'budget']);
    await c.patch('/financial-profile', { currency: 'USD' }).expect(409);
  });
  it('exports and deletes everything', async () => {
    const c = client();
    const email = await c.onboarded({ goal: { name: 'G', targetAmount: '100' }, expenses: [{ name: 'Rent', amount: '400', categoryKey: 'rent', tracking: 'BILL', nextDate: today }] });
    await c.spend('10');
    await c.post('/wishlist', wish);
    await c.post('/purchase-plans/generate');
    const dump = await c.get('/users/me/export').expect(200);
    expect(dump.body.transactions).toHaveLength(1);
    expect(JSON.stringify(dump.body)).not.toMatch(/passwordHash|tokenHash/);
    await c.del('/users/me', { password: 'wrong-password-1' }).expect(403);
    await c.del('/users/me', { password: PASSWORD }).expect(204);
    await c.get('/users/me').expect(401);
    expect(await ctx.app.get(PrismaService).user.count({ where: { email } })).toBe(0);
  });
  it('reports health and hides internals on errors', async () => {
    await client().get('/health/ready').expect(200);
    const c = client();
    await c.register();
    expect((await c.get('/wishlist/not-a-uuid').expect(400)).body).not.toHaveProperty('stack');
    await c.get('/nope').expect(404);
  });
});

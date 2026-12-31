import { Injectable } from '@nestjs/common';
import { CLASSIFICATIONS, positiveAmountSchema } from '@finora/contracts';
import { evaluatePurchase, generatePlan, money, monthOf, obligationsBetween, addDays, projectGoals, simulate, toAmount, calculatePosition, scorePriority, type EngineWishlistItem } from '@finora/financial-domain';
import { z } from 'zod';
import { EngineInputService, type EngineState } from '../../core/engine-input.service.js';
import { LedgerService } from '../../core/ledger.service.js';
import type { LlmTool } from './llm-provider.js';

export interface PurchaseDraft { name: string; price: string; classification: (typeof CLASSIFICATIONS)[number] }
/** State of one advisor reply. Everything is loaded for the signed-in user, so tools take no user id. */
export interface ToolSession { userId: string; state: EngineState; draft: PurchaseDraft | null }

const none = z.object({});
/** Refers to a wishlist item by id, or describes something the user mentioned with its price. */
const target = z.object({
  wishlistItemId: z.string().nullable().describe('Id from getWishlist, or null when the item is not on the wishlist'),
  name: z.string().describe('What the user wants to buy'),
  price: z.string().nullable().describe('Price stated by the user, such as "12000". Null for wishlist items. Never guess a price.'),
});
const TOOLS = {
  getFinancialOverview: { input: none, description: 'Balances, income, obligations, projected month end and this month’s spending by type.' },
  getSafeToSpend: { input: none, description: 'How much can be spent safely right now, with every protected amount.' },
  getWishlist: { input: none, description: 'Active wishlist items with price, priority score, affordability and recommended action.' },
  evaluatePurchase: { input: target, description: 'Full evaluation of buying one item. Call this before advising on any purchase.' },
  simulatePurchase: { input: target.extend({ monthOffset: z.number().describe('0 for now, 1 for next month, up to 11') }), description: 'Effect of a purchase on later months, goals and other plans. Changes nothing.' },
  getMonthlyPlan: { input: none, description: 'The purchase plan by month and how much each month can fund.' },
  getSavingsGoals: { input: none, description: 'Savings goals with progress, required contribution and expected completion.' },
  suggestAlternativePlan: { input: target, description: 'Other ways to buy an item: a later month, a safe budget for a cheaper option, or doing it first.' },
  createPurchaseDraft: {
    input: z.object({ name: z.string(), price: z.string().describe('Price stated by the user. Never guess it.'), classification: z.enum(CLASSIFICATIONS) }),
    description: 'Prepares a new wishlist item when the user asks to add one. It is saved only after the user confirms it in the app.',
  },
} as const;
export type ToolName = keyof typeof TOOLS;

export const toolDefinitions: LlmTool[] = Object.entries(TOOLS).map(([name, { input, description }]) => ({
  name, description, inputSchema: z.toJSONSchema(input),
}));
for (const tool of toolDefinitions) delete tool.inputSchema.$schema;

const MAX_OBLIGATIONS = 10;
const OBLIGATION_DAYS = 45;

@Injectable()
export class AdvisorTools {
  constructor(private readonly engine: EngineInputService, private readonly ledger: LedgerService) {}

  async open(userId: string): Promise<ToolSession> {
    return { userId, state: await this.engine.load(userId), draft: null };
  }

  async run(session: ToolSession, name: string, rawInput: unknown): Promise<unknown> {
    if (!Object.hasOwn(TOOLS, name)) throw new Error(`Unknown tool: ${name}`);
    const tool = name as ToolName;
    const { input, items, decisions, context } = session.state;
    switch (tool) {
      case 'getFinancialOverview': {
        const month = monthOf(input.today);
        return { ...calculatePosition(input), spendingThisMonth: (await this.ledger.monthTotals(session.userId, input.currency, month, month)).get(month) ?? null };
      }
      case 'getSafeToSpend': return calculatePosition(input).safeToSpend;
      case 'getWishlist': return this.wishlist(session);
      case 'evaluatePurchase': return evaluatePurchase(input, this.resolve(session, TOOLS.evaluatePurchase.input.parse(rawInput)), context.weights);
      case 'simulatePurchase': {
        const request = TOOLS.simulatePurchase.input.parse(rawInput);
        const item = this.resolve(session, request);
        const monthOffset = Math.min(11, Math.max(0, Math.round(request.monthOffset)));
        const { difference, risks, planChanges, goalChanges, simulated } = simulate(input, items, decisions, [
          { type: 'PURCHASE', name: item.name, amount: item.price, monthOffset, wishlistItemId: items.some((i) => i.id === item.id) ? item.id : null },
        ], context.weights);
        return { difference, risks, planChanges, goalChanges, months: simulated.months.slice(0, 6) };
      }
      case 'getMonthlyPlan': {
        const plan = generatePlan(input, items, decisions, context.weights);
        return { months: plan.months.slice(0, 6), items: plan.items.map(({ name: itemName, status, action, score, month, price, monthlySaving, uncovered }) => ({ name: itemName, status, action, score, month, price, monthlySaving, uncovered })) };
      }
      case 'getSavingsGoals': {
        const projections = projectGoals(input);
        return input.goals.map((g) => {
          const p = projections.find((projection) => projection.goalId === g.id);
          return { name: g.name, targetAmount: g.targetAmount, savedAmount: g.savedAmount, monthlyContribution: g.monthlyContribution, targetDate: g.targetDate, remaining: p?.remaining, progress: p?.progress, requiredMonthly: p?.requiredMonthly, completionMonth: p?.completionMonth, feasibility: p?.feasibility };
        });
      }
      case 'suggestAlternativePlan': {
        const item = this.resolve(session, TOOLS.suggestAlternativePlan.input.parse(rawInput));
        const plan = generatePlan(input, [...items.filter((i) => i.id !== item.id), item], decisions, context.weights);
        const planned = plan.items.find((i) => i.itemId === item.id);
        return { recommendedMonth: planned?.month, monthlySaving: planned?.monthlySaving, alternatives: planned?.alternatives, safeBudgetNow: evaluatePurchase(input, item, context.weights).affordableBudget };
      }
      case 'createPurchaseDraft': {
        const draft = TOOLS.createPurchaseDraft.input.extend({ name: z.string().trim().min(1).max(120), price: positiveAmountSchema }).parse(rawInput);
        session.draft = { ...draft, price: toAmount(draft.price) };
        return { status: 'awaiting_user_confirmation', ...session.draft };
      }
    }
  }

  wishlist({ state: { input, items, context } }: ToolSession) {
    return items.map((item) => {
      const e = evaluatePurchase(input, item, context.weights);
      return { id: item.id, name: item.name, price: item.price, classification: item.classification, priorityScore: e.priority.score, affordability: e.affordability, action: e.action, suggestedMonth: e.suggestedMonth, neededBy: item.neededBy };
    }).sort((a, b) => b.priorityScore - a.priorityScore);
  }

  resolve({ state: { items } }: ToolSession, request: z.infer<typeof target>): EngineWishlistItem {
    if (request.wishlistItemId) {
      // Looking it up among the user's own items is what keeps other users' ids out of reach.
      const item = items.find((i) => i.id === request.wishlistItemId);
      if (!item) throw new Error('That wishlist item does not exist');
      return item;
    }
    if (!request.price || !positiveAmountSchema.safeParse(request.price).success) throw new Error('A price is needed. Ask the user for it.');
    return {
      id: 'draft', name: request.name.slice(0, 120), price: request.price, classification: 'IMPORTANT', necessity: 50, urgency: 50, personalImportance: 50, postponementImpact: 30,
      priorityOverride: null, neededBy: null, monthlyPriceChangePercent: 0, linkedGoalId: null,
    };
  }

  /** The least data that answers most questions. No names, emails, accounts, notes or transactions. */
  snapshot(session: ToolSession) {
    const { input, context } = session.state;
    const position = calculatePosition(input);
    return {
      today: input.today, currency: input.currency,
      position: { actualBalance: position.actualBalance, projectedEndOfMonth: position.projectedEndOfMonth, income: position.income },
      safeToSpend: position.safeToSpend,
      upcomingObligations: obligationsBetween(input, input.today, addDays(input.today, OBLIGATION_DAYS)).slice(0, MAX_OBLIGATIONS)
        .map((o) => ({ name: o.name, amount: toAmount(o.amount), dueDate: o.dueDate, isEssential: o.isEssential, isOverdue: o.isOverdue })),
      wishlist: session.state.items.map((i) => ({ id: i.id, name: i.name, price: i.price, classification: i.classification, priorityScore: scorePriority(i, input.today, context.weights).score })),
      goals: input.goals.map((g) => ({ name: g.name, targetAmount: g.targetAmount, savedAmount: g.savedAmount, monthlyContribution: g.monthlyContribution })),
    };
  }
  impact({ state: { input } }: ToolSession) {
    const position = calculatePosition(input);
    return { currentBalance: money(position.actualBalance).toNumber(), projectedBalance: money(position.projectedEndOfMonth).toNumber(), safeToSpend: money(position.safeToSpend.amount).toNumber() };
  }
}

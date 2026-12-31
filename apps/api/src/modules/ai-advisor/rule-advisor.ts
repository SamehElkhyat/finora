import { Injectable } from '@nestjs/common';
import type { FinancialAdvisorResponse } from '@finora/contracts';
import { calculatePosition, evaluatePurchase, generatePlan, monthOf, projectGoals, renderMessage, type EngineWishlistItem, type Message, type PurchaseAction } from '@finora/financial-domain';
import { LedgerService } from '../../core/ledger.service.js';
import { numbersIn } from './advisor-guard.js';
import { AdvisorTools, type ToolSession } from './advisor-tools.js';

type Answer = Omit<FinancialAdvisorResponse, 'financialImpact'>;
const TYPE_BY_ACTION: Record<PurchaseAction, FinancialAdvisorResponse['recommendationType']> = {
  BUY_NOW: 'BUY', BUY_THIS_MONTH: 'BUY', PLAN_NEXT_MONTH: 'SAVE', SAVE_FIRST: 'SAVE', POSTPONE: 'POSTPONE', FIND_CHEAPER_ALTERNATIVE: 'RECONSIDER', NOT_RECOMMENDED: 'RECONSIDER',
};
const ACTIONS = {
  OPEN_PLAN: { en: ['Open the monthly plan', 'See when each purchase is funded.'], ar: ['افتح الخطة الشهرية', 'اعرف موعد تمويل كل عملية شراء.'] },
  OPEN_SIMULATOR: { en: ['Try it in the simulator', 'Compare buying now with waiting.'], ar: ['جرّبه في المحاكي', 'قارن بين الشراء الآن والانتظار.'] },
  OPEN_GOALS: { en: ['Open savings goals', 'Set a monthly contribution.'], ar: ['افتح أهداف الادخار', 'حدد مساهمة شهرية.'] },
  OPEN_BUDGET: { en: ['Open your budget', 'Check limits by category.'], ar: ['افتح ميزانيتك', 'راجع الحدود حسب الفئة.'] },
  OPEN_EXPENSES: { en: ['Review essential expenses', 'Check what is due next.'], ar: ['راجع المصروفات الأساسية', 'اعرف المستحق القادم.'] },
  OPEN_WISHLIST: { en: ['Open the wishlist', 'Adjust priorities and prices.'], ar: ['افتح قائمة الرغبات', 'عدّل الأولويات والأسعار.'] },
} as const;
const MONTH_WORDS = /this month|what should i buy|شهر|ماذا أشتري|اشتري ايه|أشتري إيه/i;
const PRIORITY_WORDS = /priorit|which .*first|أولوي|أولاً|الأول/i;
const SAVING_WORDS = /\bsav(e|ing)|goal|ادخ|أدخر|توفير|هدف/i;
const SPENDING_WORDS = /too much|spending|unnecessary|مصروف|أنفق|إنفاق|بصرف/i;

/** Answers common questions from engine results alone. Used when AI is off, unavailable or fails a check. */
@Injectable()
export class RuleAdvisor {
  constructor(private readonly tools: AdvisorTools, private readonly ledger: LedgerService) {}

  async answer(session: ToolSession, question: string): Promise<Answer> {
    const { input, items, decisions, context } = session.state;
    const position = calculatePosition(input);
    const say = (message: Message) => renderMessage(message, context.locale, input.currency);
    const act = (...types: (keyof typeof ACTIONS)[]): Answer['suggestedActions'] =>
      types.map((actionType) => ({ actionType, title: ACTIONS[actionType][context.locale][0], description: ACTIONS[actionType][context.locale][1] }));
    const reply = (recommendationType: Answer['recommendationType'], message: Message, extra: Partial<Answer>): Answer =>
      ({ message: say(message), recommendationType, confidence: 1, reasoning: [], suggestedActions: [], warnings: [], ...extra });

    const item = this.findItem(session, question);
    if (item) {
      const result = evaluatePurchase(input, item, context.weights);
      const params = { name: item.name, price: result.price, safe: position.safeToSpend.amount, budget: result.affordableBudget, month: result.suggestedMonth ?? '' };
      const code = result.action === 'BUY_NOW' ? 'advisor.buy' : result.action === 'FIND_CHEAPER_ALTERNATIVE' ? 'advisor.cheaper' : result.suggestedMonth ? 'advisor.wait' : 'advisor.no';
      return reply(TYPE_BY_ACTION[result.action], { code, params }, { reasoning: result.reasons.map(say), warnings: result.constraints.map(say), suggestedActions: act('OPEN_SIMULATOR', 'OPEN_PLAN') });
    }
    const separator = context.locale === 'ar' ? '، ' : ', ';
    if (PRIORITY_WORDS.test(question) && items.length) {
      const names = this.tools.wishlist(session).slice(0, 3).map((i) => i.name).join(separator);
      return reply('OPTIMIZE', { code: 'advisor.topPriorities', params: { names } }, { suggestedActions: act('OPEN_WISHLIST', 'OPEN_PLAN') });
    }
    if (SAVING_WORDS.test(question) && input.goals.length) {
      const [first, ...others] = projectGoals(input).filter((g) => g.feasibility !== 'COMPLETED').map((g) => ({ goal: { code: 'advisor.goal', params: { name: g.name, remaining: g.remaining, progress: g.progress } }, reasons: g.reasons }));
      if (first) return reply('SAVE', first.goal, { reasoning: [...first.reasons.map(say), ...others.map((o) => say(o.goal))], suggestedActions: act('OPEN_GOALS') });
    }
    if (SPENDING_WORDS.test(question)) {
      const month = monthOf(input.today);
      const totals = (await this.ledger.monthTotals(session.userId, input.currency, month, month)).get(month);
      return reply('OPTIMIZE', { code: 'advisor.optional', params: { amount: totals?.discretionary ?? '0', essential: totals?.essential ?? '0' } }, { suggestedActions: act('OPEN_BUDGET') });
    }
    if (MONTH_WORDS.test(question)) {
      const now = generatePlan(input, items, decisions, context.weights).items.filter((i) => i.status === 'SCHEDULED' && i.month === monthOf(input.today));
      if (now.length) return reply('BUY', { code: 'advisor.monthPlan', params: { names: now.map((i) => i.name).join(separator) } }, { reasoning: now.slice(0, 3).flatMap((i) => i.reasons.slice(1).map((r) => `${i.name}: ${say(r)}`)), suggestedActions: act('OPEN_PLAN') });
      return reply('SAVE', { code: 'advisor.monthPlanEmpty', params: { safe: position.safeToSpend.amount } }, { suggestedActions: act('OPEN_PLAN') });
    }
    const { safeToSpend } = position;
    return reply('OPTIMIZE', { code: 'advisor.overview', params: { balance: position.actualBalance, safe: safeToSpend.amount, date: safeToSpend.protectedUntil } }, {
      warnings: Number(safeToSpend.shortfall) > 0 ? [say({ code: 'constraint.shortfall', params: { amount: safeToSpend.shortfall } })] : [], suggestedActions: act('OPEN_EXPENSES', 'OPEN_PLAN'),
    });
  }

  /** A wishlist item named in the question, or an unnamed purchase with a price in it. */
  private findItem(session: ToolSession, question: string): EngineWishlistItem | null {
    const text = question.toLowerCase();
    const named = session.state.items.filter((i) => text.includes(i.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (named) return named;
    const price = numbersIn(question).find((n) => n > 0);
    if (!price || !/buy|afford|purchase|cost|أشتري|اشتري|شراء|سعر/i.test(question)) return null;
    const name = session.state.context.locale === 'ar' ? 'هذا المنتج' : 'this item';
    return this.tools.resolve(session, { wishlistItemId: null, name, price: price.toFixed(2) });
  }
}

import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { PlanDecisionInput, PlanItemDto, PurchasePlanDto } from '@finora/contracts';
import { DEFAULT_HORIZON_MONTHS, generatePlan, monthOf, PLANNER_VERSION, type PlannedItem, type PurchasePlanResult } from '@finora/financial-domain';
import { AppError, invalidField, notFound } from '../../common/errors.js';
import { EngineInputService, type EngineState } from '../../core/engine-input.service.js';
import { json, lockOwned, PrismaService } from '../../core/prisma.service.js';
import { amountOf } from '../../core/values.js';
import type { Prisma } from '../../generated/prisma/client.js';

const include = { items: { include: { wishlistItem: { select: { classification: true, status: true } } } } } satisfies Prisma.PurchasePlanInclude;
type StoredPlan = Prisma.PurchasePlanGetPayload<{ include: typeof include }>;

/** Changes when anything that could move the plan changes. The day within a month is left out on purpose. */
function fingerprintOf({ input, items, decisions, context }: EngineState): string {
  const { today, committedPurchases: _derived, ...finances } = input;
  return createHash('sha256').update(JSON.stringify([PLANNER_VERSION, monthOf(today), finances, items, decisions, context.weights])).digest('hex');
}

@Injectable()
export class PlanService {
  constructor(private readonly prisma: PrismaService, private readonly engine: EngineInputService) {}

  async current(userId: string, loaded?: EngineState): Promise<PurchasePlanDto | null> {
    const plan = await this.prisma.purchasePlan.findFirst({ where: { userId, isActive: true }, include });
    if (!plan) return null;
    return toDto(plan, fingerprintOf(loaded ?? (await this.engine.load(userId))));
  }

  /** Starts a new plan. Earlier plans are kept, and the user's decisions carry over. */
  async generate(userId: string): Promise<PurchasePlanDto> {
    return this.calculate(userId, null);
  }
  async recalculate(userId: string, planId: string): Promise<PurchasePlanDto> {
    return this.calculate(userId, planId);
  }

  private async calculate(userId: string, planId: string | null): Promise<PurchasePlanDto> {
    const state = await this.engine.load(userId);
    const result = generatePlan(state.input, state.items, state.decisions, state.context.weights, DEFAULT_HORIZON_MONTHS);
    const fields = { fingerprint: fingerprintOf(state), months: json(result.months), generatedAt: new Date(), horizonMonths: DEFAULT_HORIZON_MONTHS };
    const plan = await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'User', userId, userId);
      const active = await tx.purchasePlan.findFirst({ where: { userId, isActive: true, ...(planId ? { id: planId } : {}) }, include: { items: true } });
      if (planId && !active) throw notFound('Purchase plan');
      const kept = new Map(active?.items.map((item) => [item.wishlistItemId, item]));
      let id = planId;
      if (id) {
        await tx.purchasePlan.update({ where: { id }, data: fields });
        await tx.purchasePlanItem.deleteMany({ where: { planId: id } });
      } else {
        await tx.purchasePlan.updateMany({ where: { userId, isActive: true }, data: { isActive: false } });
        id = (await tx.purchasePlan.create({ data: { ...fields, userId, currency: state.context.currency } })).id;
      }
      const target = id;
      await tx.purchasePlanItem.createMany({
        data: result.items.map((item) => {
          const previous = kept.get(item.itemId);
          return {
            ...(planId && previous ? { id: previous.id } : {}), planId: target, wishlistItemId: item.itemId, month: item.month, price: item.price, result: json(item),
            decision: previous?.decision ?? 'SUGGESTED', isLocked: previous?.isLocked ?? false, isUserMonth: previous?.isUserMonth ?? false, monthlyLimit: previous?.monthlyLimit ?? null,
          };
        }),
      });
      return tx.purchasePlan.findUniqueOrThrow({ where: { id: target }, include });
    });
    return toDto(plan, fields.fingerprint);
  }

  /** Records what the user decided about one item, then fits everything else around it. */
  async decide(userId: string, planId: string, itemId: string, input: PlanDecisionInput): Promise<PurchasePlanDto> {
    const { context } = await this.engine.load(userId);
    const thisMonth = monthOf(context.today);
    await this.prisma.$transaction(async (tx) => {
      await lockOwned(tx, 'User', userId, userId);
      const item = await tx.purchasePlanItem.findFirst({ where: { id: itemId, planId, plan: { userId, isActive: true } } });
      if (!item) throw notFound('Plan item');
      if (input.month && input.month < thisMonth) throw invalidField('month', 'datePast');
      const month = input.month ?? item.month;
      const isPinning = input.decision === 'ACCEPTED' || input.isLocked === true;
      if (isPinning && !month) throw new AppError('CONFLICT', 'Choose a month for this item first');
      const isReset = input.decision === 'SUGGESTED';
      await tx.purchasePlanItem.update({
        where: { id: itemId },
        data: {
          month, decision: input.decision ?? (input.month && item.decision === 'REJECTED' ? 'SUGGESTED' : item.decision),
          isLocked: isReset || input.decision === 'REJECTED' ? false : input.isLocked ?? item.isLocked,
          isUserMonth: isReset || input.month === null ? false : input.month ? true : item.isUserMonth,
          ...(input.monthlyLimit !== undefined ? { monthlyLimit: input.monthlyLimit } : {}),
        },
      });
    });
    return this.calculate(userId, planId);
  }
}

function toDto(plan: StoredPlan, fingerprint: string): PurchasePlanDto {
  const items: PlanItemDto[] = plan.items.filter((item) => item.wishlistItem.status === 'ACTIVE').map((item) => ({
    ...(item.result as unknown as PlannedItem), id: item.id, classification: item.wishlistItem.classification, decision: item.decision, isLocked: item.isLocked,
    isUserMonth: item.isUserMonth, monthlyLimit: item.monthlyLimit ? amountOf(item.monthlyLimit) : null,
  }));
  return {
    id: plan.id, generatedAt: plan.generatedAt.toISOString(), currency: plan.currency, isStale: plan.fingerprint !== fingerprint,
    months: plan.months as unknown as PurchasePlanResult['months'],
    items: items.sort((a, b) => (a.month ?? '9999').localeCompare(b.month ?? '9999') || b.score - a.score),
  };
}

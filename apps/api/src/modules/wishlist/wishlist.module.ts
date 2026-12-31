import { Controller, Delete, Get, HttpCode, Injectable, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  purchaseItemSchema, updateWishlistItemSchema, wishlistItemSchema, wishlistQuerySchema, type WishlistItemDto, type WishlistItemInput,
} from '@finora/contracts';
import { evaluatePurchase } from '@finora/financial-domain';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors.js';
import { Id, IdempotencyKey, UserId, ZodBody, ZodQuery } from '../../common/http.js';
import { EngineInputService, toEngineItem } from '../../core/engine-input.service.js';
import { LedgerService } from '../../core/ledger.service.js';
import { toCategoryDto } from '../../core/mappers.js';
import { lockOwned, PrismaService } from '../../core/prisma.service.js';
import { assertNotFuture, UserContextService } from '../../core/user-context.service.js';
import { amountOf, dateOrNull, defined, toDate, toIso } from '../../core/values.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { TransactionsService } from '../transactions/transactions.service.js';

type Query = z.infer<typeof wishlistQuerySchema>;
const inView: Record<Query['view'], (item: WishlistItemDto) => boolean> = {
  all: (i) => i.status !== 'PURCHASED',
  essential: (i) => i.classification === 'ESSENTIAL' && i.status !== 'PURCHASED',
  important: (i) => i.classification === 'IMPORTANT' && i.status !== 'PURCHASED',
  luxury: (i) => i.classification === 'LUXURY' && i.status !== 'PURCHASED',
  ready: (i) => i.evaluation?.affordability === 'AFFORDABLE_NOW',
  saving: (i) => i.evaluation !== null && i.evaluation.affordability !== 'AFFORDABLE_NOW',
  planned: (i) => i.status === 'PLANNED',
  purchased: (i) => i.status === 'PURCHASED',
  deferred: (i) => i.status === 'DEFERRED',
};

@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService, private readonly engine: EngineInputService, private readonly contexts: UserContextService,
    private readonly ledger: LedgerService, private readonly transactions: TransactionsService,
  ) {}

  async list(userId: string, query: Query = { view: 'all' }): Promise<WishlistItemDto[]> {
    const [state, rows] = await Promise.all([
      this.engine.load(userId),
      this.prisma.wishlistItem.findMany({
        where: { userId, ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}) },
        include: { category: true, goal: { select: { id: true } }, purchase: true, planItems: { where: { plan: { isActive: true } } } }, orderBy: { createdAt: 'desc' },
      }),
    ]);
    const items = rows.map((row): WishlistItemDto => {
      const planItem = row.planItems[0];
      const isPlanned = row.status === 'ACTIVE' && planItem !== undefined && planItem.decision !== 'REJECTED' && (planItem.decision === 'ACCEPTED' || planItem.isLocked || planItem.isUserMonth);
      const isEvaluated = row.status !== 'PURCHASED' && row.currency === state.context.currency;
      return {
        ...toEngineItem(row), description: row.description, currency: row.currency, category: row.category ? toCategoryDto(row.category) : null, productUrl: row.productUrl, imageUrl: row.imageUrl,
        notes: row.notes, status: isPlanned ? 'PLANNED' : row.status, plannedMonth: row.status === 'ACTIVE' && planItem?.decision !== 'REJECTED' ? planItem?.month ?? null : null,
        evaluation: isEvaluated ? evaluatePurchase(state.input, toEngineItem(row), state.context.weights) : null,
        purchase: row.purchase ? { amount: amountOf(row.purchase.actualPrice), date: toIso(row.purchase.purchasedOn) } : null, updatedAt: row.updatedAt.toISOString(),
      };
    });
    return items.filter(inView[query.view]).sort((a, b) => (b.evaluation?.priority.score ?? -1) - (a.evaluation?.priority.score ?? -1));
  }
  async get(userId: string, id: string): Promise<WishlistItemDto> {
    const item = [...(await this.list(userId)), ...(await this.list(userId, { view: 'purchased' }))].find((i) => i.id === id);
    if (!item) throw notFound('Wishlist item');
    return item;
  }

  private async assertCategory(userId: string, id: string | null | undefined) {
    if (id && !(await this.prisma.transactionCategory.count({ where: { id, userId, kind: 'EXPENSE' } }))) throw notFound('Category');
  }
  async create(userId: string, input: WishlistItemInput): Promise<{ id: string }> {
    const { currency } = await this.contexts.get(userId);
    await this.assertCategory(userId, input.categoryId);
    const { neededBy, ...rest } = input;
    const { id } = await this.prisma.wishlistItem.create({ data: { ...defined(rest), userId, currency, neededBy: dateOrNull(neededBy) } });
    return { id };
  }
  async update(userId: string, id: string, input: z.infer<typeof updateWishlistItemSchema>): Promise<void> {
    await this.assertCategory(userId, input.categoryId);
    const { neededBy, ...rest } = input;
    const { count } = await this.prisma.wishlistItem.updateMany({
      where: { id, userId, status: { not: 'PURCHASED' } }, data: { ...defined(rest), ...(neededBy !== undefined ? { neededBy: dateOrNull(neededBy) } : {}) },
    });
    if (count === 0) throw notFound('Wishlist item');
  }
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.wishlistItem.deleteMany({ where: { id, userId } });
    if (count === 0) throw notFound('Wishlist item');
  }

  /** Records the real expense, closes the item and releases the money saved for it, all or nothing. */
  async purchase(userId: string, id: string, input: z.infer<typeof purchaseItemSchema>, key: string | null) {
    assertNotFuture(input.date, (await this.contexts.get(userId)).today);
    const transactionId = await this.ledger.once(userId, key, async (tx) => {
      await lockOwned(tx, 'WishlistItem', id, userId);
      const item = await tx.wishlistItem.findUniqueOrThrow({ where: { id }, include: { planItems: { where: { plan: { isActive: true } } } } });
      if (item.status === 'PURCHASED') throw new AppError('ALREADY_PURCHASED');
      const entryId = await this.transactions.recordEntry(tx, userId, key, { type: 'EXPENSE', description: item.name, ...input });
      // The item's own classification decides whether this counted as an essential purchase.
      await tx.transaction.update({ where: { id: entryId }, data: { isEssential: item.classification === 'ESSENTIAL' } });
      await tx.purchaseRecord.create({
        data: { userId, wishlistItemId: id, transactionId: entryId, name: item.name, plannedPrice: item.price, plannedMonth: item.planItems[0]?.month ?? null, actualPrice: input.amount, purchasedOn: toDate(input.date) },
      });
      await tx.wishlistItem.update({ where: { id }, data: { status: 'PURCHASED' } });
      await tx.savingsGoal.updateMany({ where: { userId, wishlistItemId: id }, data: { status: 'ARCHIVED' } });
      return entryId;
    });
    return this.transactions.get(userId, transactionId);
  }
}

@ApiTags('wishlist')
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}
  @Get() list(@UserId() userId: string, @ZodQuery(wishlistQuerySchema) query: Query) { return this.wishlist.list(userId, query); }
  @Get(':id') get(@UserId() userId: string, @Id() id: string) { return this.wishlist.get(userId, id); }
  @Post() create(@UserId() userId: string, @ZodBody(wishlistItemSchema) body: WishlistItemInput) { return this.wishlist.create(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateWishlistItemSchema) body: z.infer<typeof updateWishlistItemSchema>) { return this.wishlist.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.wishlist.remove(userId, id); }
  @Post(':id/purchase') purchase(@UserId() userId: string, @Id() id: string, @ZodBody(purchaseItemSchema) body: z.infer<typeof purchaseItemSchema>, @IdempotencyKey() key: string | null) { return this.wishlist.purchase(userId, id, body, key); }
}
@Module({ imports: [TransactionsModule], controllers: [WishlistController], providers: [WishlistService], exports: [WishlistService] })
export class WishlistModule {}

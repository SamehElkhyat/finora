import { Controller, Delete, Get, HttpCode, Injectable, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { accountSchema, categorySchema, updateAccountSchema, updateCategorySchema, type AccountDto, type CategoryDto } from '@finora/contracts';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors.js';
import { Id, UserId, ZodBody } from '../../common/http.js';
import { LedgerService } from '../../core/ledger.service.js';
import { toCategoryDto } from '../../core/mappers.js';
import { isUniqueViolation, PrismaService } from '../../core/prisma.service.js';
import { defined } from '../../core/values.js';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService) {}

  async list(userId: string): Promise<AccountDto[]> {
    const [accounts, balances] = await Promise.all([
      this.prisma.financialAccount.findMany({ where: { userId, archivedAt: null }, orderBy: { createdAt: 'asc' } }), this.ledger.balances(userId),
    ]);
    return accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, currency: a.currency, balance: balances.get(a.id) ?? '0.00', isSpendable: a.isSpendable, isArchived: false }));
  }
  async create(userId: string, input: z.infer<typeof accountSchema>): Promise<{ id: string }> {
    const { id } = await this.prisma.financialAccount.create({ data: { ...input, userId, isSpendable: input.isSpendable ?? input.type !== 'SAVINGS' } });
    return { id };
  }
  async update(userId: string, id: string, input: z.infer<typeof updateAccountSchema>): Promise<void> {
    const { count } = await this.prisma.financialAccount.updateMany({ where: { id, userId, archivedAt: null }, data: defined(input) });
    if (count === 0) throw notFound('Account');
  }
  /** Accounts with money in them must be emptied first, or the money would vanish from every total. */
  async archive(userId: string, id: string): Promise<void> {
    const balance = (await this.ledger.balances(userId)).get(id);
    if (balance === undefined) throw notFound('Account');
    if (Number(balance) !== 0) throw new AppError('ACCOUNT_IN_USE', 'Transfer the remaining balance before removing the account');
    await this.prisma.financialAccount.updateMany({ where: { id, userId }, data: { archivedAt: new Date() } });
  }
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}
  async list(userId: string): Promise<CategoryDto[]> {
    return (await this.prisma.transactionCategory.findMany({ where: { userId, archivedAt: null }, orderBy: { createdAt: 'asc' } })).map(toCategoryDto);
  }
  async create(userId: string, input: z.infer<typeof categorySchema>): Promise<CategoryDto> {
    return toCategoryDto(await this.prisma.transactionCategory.create({ data: { ...input, userId } }).catch(nameTaken));
  }
  async update(userId: string, id: string, input: z.infer<typeof updateCategorySchema>): Promise<void> {
    // A renamed built-in category loses its key, so the user's own name is shown instead of a translation.
    const { count } = await this.prisma.transactionCategory.updateMany({ where: { id, userId, archivedAt: null }, data: { ...defined(input), ...(input.name ? { key: null } : {}) } }).catch(nameTaken);
    if (count === 0) throw notFound('Category');
  }
  async archive(userId: string, id: string): Promise<void> {
    const inUse = await this.prisma.recurringExpense.count({ where: { userId, categoryId: id, isActive: true } });
    if (inUse > 0) throw new AppError('CATEGORY_IN_USE');
    const { count } = await this.prisma.transactionCategory.updateMany({ where: { id, userId, archivedAt: null }, data: { archivedAt: new Date() } });
    if (count === 0) throw notFound('Category');
  }
}
const nameTaken = (error: unknown): never => { throw isUniqueViolation(error) ? new AppError('CONFLICT', 'A category with this name already exists') : error; };

@ApiTags('accounts')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}
  @Get() list(@UserId() userId: string) { return this.accounts.list(userId); }
  @Post() create(@UserId() userId: string, @ZodBody(accountSchema) body: z.infer<typeof accountSchema>) { return this.accounts.create(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateAccountSchema) body: z.infer<typeof updateAccountSchema>) { return this.accounts.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) archive(@UserId() userId: string, @Id() id: string) { return this.accounts.archive(userId, id); }
}
@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}
  @Get() list(@UserId() userId: string) { return this.categories.list(userId); }
  @Post() create(@UserId() userId: string, @ZodBody(categorySchema) body: z.infer<typeof categorySchema>) { return this.categories.create(userId, body); }
  @Patch(':id') @HttpCode(204) update(@UserId() userId: string, @Id() id: string, @ZodBody(updateCategorySchema) body: z.infer<typeof updateCategorySchema>) { return this.categories.update(userId, id, body); }
  @Delete(':id') @HttpCode(204) archive(@UserId() userId: string, @Id() id: string) { return this.categories.archive(userId, id); }
}
@Module({ controllers: [AccountsController, CategoriesController], providers: [AccountsService, CategoriesService] })
export class AccountsModule {}

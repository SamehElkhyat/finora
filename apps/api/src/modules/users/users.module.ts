import { Controller, Delete, Get, HttpCode, Injectable, Module, Patch, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { deleteAccountSchema, updatePreferencesSchema, updateUserSchema, type PreferencesInput, type UserDto } from '@finora/contracts';
import { DEFAULT_WEIGHTS, todayIn, type PriorityWeights } from '@finora/financial-domain';
import type { Response } from 'express';
import { AppError } from '../../common/errors.js';
import { UserId, ZodBody } from '../../common/http.js';
import { AuditService } from '../../core/audit.service.js';
import { json, PrismaService } from '../../core/prisma.service.js';
import { defined } from '../../core/values.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService, private readonly audit: AuditService) {}

  async me(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true, preference: true, financialProfile: true } });
    if (!user?.profile || !user.preference || !user.financialProfile) throw new AppError('UNAUTHENTICATED');
    const { preference: p, profile, financialProfile } = user;
    return {
      id: user.id, email: user.email, fullName: profile.fullName, timezone: profile.timezone, emailVerified: user.emailVerifiedAt !== null,
      onboarded: financialProfile.onboardedAt !== null, currency: financialProfile.currency, today: todayIn(profile.timezone),
      preferences: {
        locale: p.locale === 'ar' ? 'ar' : 'en', theme: p.theme as UserDto['preferences']['theme'],
        notificationFrequency: p.notificationFrequency as UserDto['preferences']['notificationFrequency'],
        mutedNotifications: p.mutedNotifications, aiEnabled: p.aiEnabled, priorityWeights: (p.priorityWeights as PriorityWeights | null) ?? DEFAULT_WEIGHTS,
      },
    };
  }
  async update(userId: string, input: { fullName?: string; timezone?: string }) {
    await this.prisma.userProfile.update({ where: { userId }, data: defined(input) });
    return this.me(userId);
  }
  async updatePreferences(userId: string, { priorityWeights, ...rest }: PreferencesInput) {
    await this.prisma.userPreference.update({ where: { userId }, data: { ...defined(rest), ...(priorityWeights ? { priorityWeights: json(priorityWeights) } : {}) } });
    return this.me(userId);
  }

  /** Everything the user entered, without credentials or tokens. */
  async export(userId: string) {
    const own = { where: { userId } };
    const [account, financialProfile, accounts, categories, incomeSources, transactions, recurringExpenses, obligations, budgets, wishlist, plans, purchases, goals, simulations, conversations, notifications] = await Promise.all([
      this.me(userId), this.prisma.financialProfile.findUnique(own), this.prisma.financialAccount.findMany(own), this.prisma.transactionCategory.findMany(own),
      this.prisma.incomeSource.findMany(own), this.prisma.transaction.findMany(own), this.prisma.recurringExpense.findMany(own), this.prisma.financialObligation.findMany(own),
      this.prisma.monthlyBudget.findMany(own), this.prisma.wishlistItem.findMany(own), this.prisma.purchasePlan.findMany({ ...own, include: { items: true } }),
      this.prisma.purchaseRecord.findMany(own), this.prisma.savingsGoal.findMany({ ...own, include: { contributions: true } }),
      this.prisma.simulation.findMany(own), this.prisma.advisorConversation.findMany({ ...own, include: { messages: true } }), this.prisma.notification.findMany(own),
    ]);
    await this.audit.log(userId, 'user.data_exported');
    return {
      exportedAt: new Date().toISOString(), account, financialProfile, accounts, categories, incomeSources, transactions, recurringExpenses, obligations, budgets,
      wishlist, plans, purchases, goals, simulations, conversations, notifications,
    };
  }
  /** Permanent. Every table that belongs to a user cascades from this row. */
  async remove(userId: string, password: string): Promise<void> {
    await this.auth.verifyPassword(userId, password);
    await this.prisma.user.delete({ where: { id: userId } });
  }
}

@ApiTags('users')
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get() me(@UserId() userId: string) { return this.users.me(userId); }
  @Patch() update(@UserId() userId: string, @ZodBody(updateUserSchema) body: { fullName?: string; timezone?: string }) { return this.users.update(userId, body); }
  @Patch('preferences') preferences(@UserId() userId: string, @ZodBody(updatePreferencesSchema) body: PreferencesInput) { return this.users.updatePreferences(userId, body); }
  @Get('export')
  async export(@UserId() userId: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Content-Disposition', 'attachment; filename="finora-export.json"');
    return this.users.export(userId);
  }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Delete() @HttpCode(204)
  remove(@UserId() userId: string, @ZodBody(deleteAccountSchema) body: { password: string }) { return this.users.remove(userId, body.password); }
}

@Module({ imports: [AuthModule], controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}

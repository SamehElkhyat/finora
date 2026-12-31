import { Injectable } from '@nestjs/common';
import { DEFAULT_WEIGHTS, todayIn, type Locale, type PriorityWeights } from '@finora/financial-domain';
import { AppError, invalidField } from '../common/errors.js';
import { PrismaService } from './prisma.service.js';

export interface UserContext { userId: string; currency: string; timezone: string; today: string; locale: Locale; weights: PriorityWeights; aiEnabled: boolean }

@Injectable()
export class UserContextService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<UserContext> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true, preference: true, financialProfile: true } });
    if (!user?.profile || !user.preference || !user.financialProfile) throw new AppError('UNAUTHENTICATED');
    return {
      userId, currency: user.financialProfile.currency, timezone: user.profile.timezone, today: todayIn(user.profile.timezone),
      locale: user.preference.locale === 'ar' ? 'ar' : 'en', aiEnabled: user.preference.aiEnabled,
      weights: (user.preference.priorityWeights as PriorityWeights | null) ?? DEFAULT_WEIGHTS,
    };
  }
}
/** The ledger records what happened. Things that have not happened yet belong to plans and schedules. */
export function assertNotFuture(date: string, today: string, field = 'date'): void {
  if (date > today) throw invalidField(field, 'dateFuture');
}

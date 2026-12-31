import { Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notificationQuerySchema } from '@finora/contracts';
import type { z } from 'zod';
import { Id, UserId, ZodQuery } from '../../common/http.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { InsightsService } from './insights.service.js';

@ApiTags('insights')
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}
  @Get() list(@UserId() userId: string) { return this.insights.refresh(userId); }
  @Post(':id/dismiss') @HttpCode(204) dismiss(@UserId() userId: string, @Id() id: string) { return this.insights.dismiss(userId, id); }
}
@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly insights: InsightsService) {}
  @Get() list(@UserId() userId: string, @ZodQuery(notificationQuerySchema) query: z.infer<typeof notificationQuerySchema>) { return this.insights.notifications(userId, query); }
  @Post('read-all') @HttpCode(204) readAll(@UserId() userId: string) { return this.insights.markRead(userId); }
  @Post(':id/read') @HttpCode(204) read(@UserId() userId: string, @Id() id: string) { return this.insights.markRead(userId, id); }
}
@Module({ imports: [BudgetsModule], controllers: [InsightsController, NotificationsController], providers: [InsightsService], exports: [InsightsService] })
export class InsightsModule {}

import { Controller, Get, HttpCode, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { planDecisionSchema, type PlanDecisionInput } from '@finora/contracts';
import { Id, UserId, ZodBody } from '../../common/http.js';
import { PlanService } from './plan.service.js';

@ApiTags('purchase-plans')
@Controller('purchase-plans')
export class PurchasePlansController {
  constructor(private readonly plans: PlanService) {}
  @Get('current') async current(@UserId() userId: string) { return { plan: await this.plans.current(userId) }; }
  @Post('generate') generate(@UserId() userId: string) { return this.plans.generate(userId); }
  @Post(':id/recalculate') @HttpCode(200) recalculate(@UserId() userId: string, @Id() id: string) { return this.plans.recalculate(userId, id); }
  @Patch(':id/items/:itemId') decide(@UserId() userId: string, @Id() id: string, @Id('itemId') itemId: string, @ZodBody(planDecisionSchema) body: PlanDecisionInput) { return this.plans.decide(userId, id, itemId, body); }
}
@Module({ controllers: [PurchasePlansController], providers: [PlanService], exports: [PlanService] })
export class PurchasePlanningModule {}

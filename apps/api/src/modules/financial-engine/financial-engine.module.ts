import { Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { evaluatePurchaseSchema, type WishlistItemInput } from '@finora/contracts';
import { UserId, ZodBody } from '../../common/http.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { InsightsModule } from '../insights/insights.module.js';
import { PurchasePlanningModule } from '../purchase-planning/purchase-planning.module.js';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module.js';
import { OverviewService } from './overview.service.js';

@ApiTags('financial-overview')
@Controller('financial-overview')
export class FinancialOverviewController {
  constructor(private readonly overview: OverviewService) {}
  @Get() get(@UserId() userId: string) { return this.overview.overview(userId); }
  @Get('safe-to-spend') safe(@UserId() userId: string) { return this.overview.safeToSpend(userId); }
}
@ApiTags('financial-engine')
@Controller('financial-engine')
export class FinancialEngineController {
  constructor(private readonly overview: OverviewService) {}
  @Post('evaluate-purchase') @HttpCode(200)
  evaluate(@UserId() userId: string, @ZodBody(evaluatePurchaseSchema) body: { wishlistItemId: string } | WishlistItemInput) { return this.overview.evaluate(userId, body); }
}
@Module({
  imports: [BudgetsModule, InsightsModule, PurchasePlanningModule, SavingsGoalsModule],
  controllers: [FinancialOverviewController, FinancialEngineController], providers: [OverviewService], exports: [OverviewService],
})
export class FinancialEngineModule {}

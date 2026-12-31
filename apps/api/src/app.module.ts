import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from './common/config.js';
import { ApiExceptionFilter } from './common/errors.js';
import { CsrfGuard } from './common/http.js';
import { CoreModule } from './core/core.module.js';
import { HealthController } from './health.controller.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { AiAdvisorModule } from './modules/ai-advisor/ai-advisor.module.js';
import { AuthGuard } from './modules/auth/auth.controller.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BudgetsModule } from './modules/budgets/budgets.module.js';
import { ExpensesModule } from './modules/expenses/expenses.module.js';
import { FinancialEngineModule } from './modules/financial-engine/financial-engine.module.js';
import { FinancialProfileModule } from './modules/financial-profile/financial-profile.module.js';
import { IncomeModule } from './modules/income/income.module.js';
import { InsightsModule } from './modules/insights/insights.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { PurchasePlanningModule } from './modules/purchase-planning/purchase-planning.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SavingsGoalsModule } from './modules/savings-goals/savings-goals.module.js';
import { SimulationsModule } from './modules/simulations/simulations.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WishlistModule } from './modules/wishlist/wishlist.module.js';

@Module({
  imports: [
    CoreModule,
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.env.LOG_LEVEL,
          // Only method, path and status are logged. Bodies hold financial data; headers and queries can hold tokens.
          serializers: {
            req: (req: { id: unknown; method: string; url: string }) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({ throttlers: [{ limit: 300, ttl: 60_000 }], skipIf: () => !config.env.RATE_LIMIT_ENABLED }),
    }),
    AuthModule, UsersModule, FinancialProfileModule, AccountsModule, IncomeModule, TransactionsModule, ExpensesModule, BudgetsModule, WishlistModule,
    PurchasePlanningModule, SavingsGoalsModule, FinancialEngineModule, SimulationsModule, AiAdvisorModule, InsightsModule, ReportsModule, JobsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}

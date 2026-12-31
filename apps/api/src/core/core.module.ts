import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../common/config.js';
import { AuditService } from './audit.service.js';
import { EngineInputService } from './engine-input.service.js';
import { LedgerService } from './ledger.service.js';
import { ObligationScheduler } from './obligation-scheduler.service.js';
import { PrismaService } from './prisma.service.js';
import { UserContextService } from './user-context.service.js';

const providers = [PrismaService, AuditService, LedgerService, ObligationScheduler, UserContextService, EngineInputService];

@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig() }, ...providers],
  exports: [AppConfig, ...providers],
})
export class CoreModule {}

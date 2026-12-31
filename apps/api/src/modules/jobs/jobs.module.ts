import { Injectable, Logger, Module, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { AppConfig } from '../../common/config.js';
import { PrismaService } from '../../core/prisma.service.js';
import { InsightsModule } from '../insights/insights.module.js';
import { InsightsService } from '../insights/insights.service.js';

const QUEUE = 'finora-maintenance';
/** Four runs a day reach every time zone soon after its midnight. Each step is safe to repeat. */
const EVERY_MS = 6 * 60 * 60_000;
const FIRST_RUN_DELAY_MS = 15_000;
const BATCH = 100;

/**
 * Keeps obligations, snapshots, insights and monthly summaries current for users who are not online.
 * With REDIS_URL, BullMQ runs it once across all API instances. Without it, a timer in this process does.
 */
@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MaintenanceService.name);
  private timers: NodeJS.Timeout[] = [];
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(private readonly config: AppConfig, private readonly prisma: PrismaService, private readonly insights: InsightsService) {}

  onApplicationBootstrap(): void {
    if (this.config.env.NODE_ENV === 'test') return;
    const url = this.config.env.REDIS_URL;
    if (!url) {
      const run = () => { this.runAll().catch((error: unknown) => this.logger.error({ err: error }, 'Maintenance failed')); };
      this.timers = [setTimeout(run, FIRST_RUN_DELAY_MS), setInterval(run, EVERY_MS)];
      return;
    }
    const connection = { url, maxRetriesPerRequest: null };
    this.queue = new Queue(QUEUE, { connection });
    this.worker = new Worker(QUEUE, () => this.runAll(), { connection });
    const onError = (error: Error) => this.logger.error({ err: error }, 'Queue error');
    this.queue.on('error', onError);
    this.worker.on('error', onError);
    this.worker.on('failed', (_job, error) => this.logger.error({ err: error }, 'Maintenance failed'));
    // Not awaited: the API must be able to start and serve people while Redis is unreachable.
    this.queue.upsertJobScheduler('maintenance', { every: EVERY_MS }, { opts: { attempts: 3, backoff: { type: 'exponential', delay: 30_000 }, removeOnComplete: 10, removeOnFail: 50 } }).catch(onError);
  }
  async onApplicationShutdown(): Promise<void> {
    this.timers.forEach((timer) => clearTimeout(timer));
    await this.worker?.close();
    await this.queue?.close();
  }

  async runAll(): Promise<{ users: number; failed: number }> {
    let cursor: string | undefined;
    let users = 0;
    let failed = 0;
    for (;;) {
      const batch = await this.prisma.user.findMany({
        where: { financialProfile: { onboardedAt: { not: null } } }, select: { id: true }, orderBy: { id: 'asc' }, take: BATCH, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const { id } of batch) {
        users += 1;
        try {
          await this.insights.snapshot(id);
          await this.insights.refresh(id);
          await this.insights.monthlySummary(id);
        } catch (error) {
          failed += 1;
          this.logger.error({ err: error, userId: id }, 'Maintenance failed for a user');
        }
      }
      if (batch.length < BATCH) break;
      cursor = batch.at(-1)?.id;
    }
    this.logger.log(`Maintenance finished: ${users} users, ${failed} failed`);
    return { users, failed };
  }
}
@Module({ imports: [InsightsModule], providers: [MaintenanceService], exports: [MaintenanceService] })
export class JobsModule {}

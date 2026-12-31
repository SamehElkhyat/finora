import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './common/http.js';
import { PrismaService } from './core/prisma.service.js';

@ApiTags('health')
@Public() @SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() live() { return { status: 'ok' }; }
  @Get('ready')
  async ready() {
    await this.prisma.$queryRaw`SELECT 1`.catch(() => { throw new ServiceUnavailableException(); });
    return { status: 'ok', database: 'ok' };
  }
}

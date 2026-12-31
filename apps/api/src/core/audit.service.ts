import { Injectable } from '@nestjs/common';
import { PrismaService, type Tx } from './prisma.service.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}
  async log(userId: string, action: string, entity?: string, entityId?: string, tx: Tx = this.prisma): Promise<void> {
    await tx.auditLog.create({ data: { userId, action, entity: entity ?? null, entityId: entityId ?? null } });
  }
}

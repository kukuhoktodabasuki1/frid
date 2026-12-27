import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

export interface AuditLogInput {
  tenantId?: string | null;
  actorId?: string | null;
  actorType: 'USER' | 'SYSTEM';
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  metadata?: unknown;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(db: Db, data: AuditLogInput) {
    return db.auditLog.create({
      data: {
        tenantId: data.tenantId ?? null,
        actorId: data.actorId ?? null,
        actorType: data.actorType,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId ?? null,
        before: data.before === undefined ? undefined : (data.before as Prisma.InputJsonValue),
        after: data.after === undefined ? undefined : (data.after as Prisma.InputJsonValue),
        reason: data.reason ?? null,
        metadata: data.metadata === undefined ? undefined : (data.metadata as Prisma.InputJsonValue),
      },
    });
  }

  async listByTenant(
    tenantId: string,
    q: { action?: string; actorId?: string; from?: string; to?: string; page: number; limit: number },
  ) {
    const where: Prisma.AuditLogWhereInput = {
      tenantId,
      ...(q.action ? { action: q.action } : {}),
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: new Date(q.from) } : {}),
              ...(q.to ? { lte: new Date(q.to) } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { data, meta: { page: q.page, limit: q.limit, total } };
  }
}

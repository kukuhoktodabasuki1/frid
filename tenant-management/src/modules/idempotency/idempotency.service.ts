import { ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { IdempotencyStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type BeginResult =
  | { replay: true; responseCode: number; responseBody: unknown }
  | { replay: false; recordId: string };

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashRequest(body: unknown): string {
    return createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');
  }

  async begin(params: {
    key: string;
    route: string;
    actorId?: string | null;
    tenantId?: string | null;
    requestHash: string;
    ttlSeconds?: number;
  }): Promise<BeginResult> {
    const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 60 * 60 * 24) * 1000);
    const actorId = params.actorId ?? '';

    try {
      const created = await this.prisma.idempotencyKey.create({
        data: {
          key: params.key,
          route: params.route,
          actorId,
          tenantId: params.tenantId ?? null,
          requestHash: params.requestHash,
          status: IdempotencyStatus.PROCESSING,
          expiresAt,
        },
      });
      return { replay: false, recordId: created.id };
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e;

      const existing = await this.prisma.idempotencyKey.findFirst({
        where: { key: params.key, route: params.route, actorId },
      });
      if (!existing) throw e;

      if (existing.requestHash !== params.requestHash) {
        throw new ConflictException('Idempotency-Key reuse with different request payload');
      }
      if (existing.status === IdempotencyStatus.COMPLETED) {
        return { replay: true, responseCode: existing.responseCode ?? 200, responseBody: existing.responseBody };
      }
      if (existing.status === IdempotencyStatus.PROCESSING) {
        throw new ConflictException('Request with this Idempotency-Key is still processing');
      }

      const reset = await this.prisma.idempotencyKey.update({
        where: { id: existing.id },
        data: {
          status: IdempotencyStatus.PROCESSING,
          requestHash: params.requestHash,
          expiresAt,
          responseCode: null,
          responseBody: Prisma.DbNull,
          errorBody: Prisma.DbNull,
        },
      });
      return { replay: false, recordId: reset.id };
    }
  }

  async complete(id: string, responseCode: number, responseBody: unknown) {
    return this.prisma.idempotencyKey.update({
      where: { id },
      data: {
        status: IdempotencyStatus.COMPLETED,
        responseCode,
        responseBody: responseBody as Prisma.InputJsonValue,
        errorBody: Prisma.DbNull,
      },
    });
  }

  async fail(id: string, statusCode: number, errorBody: unknown) {
    return this.prisma.idempotencyKey.update({
      where: { id },
      data: {
        status: statusCode >= 500 ? IdempotencyStatus.FAILED : IdempotencyStatus.COMPLETED,
        responseCode: statusCode,
        errorBody: errorBody as Prisma.InputJsonValue,
      },
    });
  }
}

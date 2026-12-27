import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConfigSource, Prisma, TenantStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../events/domain-events';
import { ConfigCryptoService } from './crypto/config-crypto.service';
import { ConfigKeyDef, ConfigSchemaRegistry } from './config-schema.registry';
import { ListConfigHistoryQueryDto } from './dto/list-config-history-query.dto';
import { PatchTenantConfigDto } from './dto/patch-tenant-config.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };
const MASK = '***';

@Injectable()
export class TenantConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly registry: ConfigSchemaRegistry,
    private readonly crypto: ConfigCryptoService,
    private readonly events: EventEmitter2,
  ) {}

  async get(tenantId: string, opts: { tenantAdminView?: boolean } = {}) {
    await this.assertTenantExists(tenantId);

    const rows = await this.prisma.tenantConfig.findMany({
      where: { tenantId, effectiveAt: { lte: new Date() } },
    });
    const byKey = new Map(rows.map((r) => [r.key, r]));

    return this.registry
      .list()
      .filter((def) => (opts.tenantAdminView ? def.visibleToTenantAdmin !== false : true))
      .map((def) => {
        const row = byKey.get(def.key);
        return {
          key: def.key,
          value: row ? this.maskedValueForResponse(row.value, def) : def.isSecret ? null : def.defaultValue ?? null,
          isSecret: def.isSecret,
          source: row?.source ?? ConfigSource.DEFAULT,
          version: row?.version ?? 0,
          updatedAt: row?.updatedAt ?? null,
          effectiveAt: row?.effectiveAt ?? null,
          editableByTenantAdmin: !!def.editableByTenantAdmin,
          description: def.description ?? null,
        };
      });
  }

  async patch(tenantId: string, dto: PatchTenantConfigDto, ctx: AuthCtx, opts: { tenantAdmin?: boolean } = {}) {
    const effectiveAt = dto.effectiveAt ? new Date(dto.effectiveAt) : new Date();
    if (effectiveAt.getTime() > Date.now()) {
      throw new BadRequestException('Scheduled config (future effectiveAt) is not supported yet');
    }

    this.assertNoDuplicateKeys(dto.items.map((i) => i.key));

    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: { include: { plan: true } } },
      });
      if (!tenant) throw new NotFoundException('Tenant not found');
      if (tenant.status === TenantStatus.DEACTIVATED) {
        throw new ConflictException('Deactivated tenant config cannot be modified');
      }

      const planFeatures = (tenant.subscription?.plan?.features ?? {}) as Record<string, unknown>;
      const results: Array<Record<string, unknown>> = [];

      const prepared = dto.items.map((item) => {
        const def = this.registry.get(item.key);
        if (!def) throw new BadRequestException(`Unknown config key: ${item.key}`);
        if (opts.tenantAdmin && !def.editableByTenantAdmin) {
          throw new ForbiddenException(`Config key is not editable by tenant admin: ${item.key}`);
        }
        this.assertEntitled(def, planFeatures);
        this.assertValueValid(def, item.value);
        return { item, def };
      });

      for (const { item, def } of prepared) {
        const existing = await tx.tenantConfig.findUnique({
          where: { tenantId_key: { tenantId, key: item.key } },
        });

        const newStoredValue = this.toStoredValue(item.value, def);
        const oldMasked = existing ? this.maskedValueForHistory(existing.value, def) : null;
        const newMasked = this.maskedValueForHistory(newStoredValue, def);

        const saved = existing
          ? await tx.tenantConfig.update({
              where: { tenantId_key: { tenantId, key: item.key } },
              data: {
                value: newStoredValue as Prisma.InputJsonValue,
                isSecret: def.isSecret,
                source: ConfigSource.OVERRIDE,
                version: { increment: 1 },
                updatedBy: ctx.actorId,
                effectiveAt,
              },
            })
          : await tx.tenantConfig.create({
              data: {
                tenantId,
                key: item.key,
                value: newStoredValue as Prisma.InputJsonValue,
                isSecret: def.isSecret,
                source: ConfigSource.OVERRIDE,
                version: 1,
                updatedBy: ctx.actorId,
                effectiveAt,
              },
            });

        await tx.tenantConfigHistory.create({
          data: {
            tenantId,
            key: item.key,
            oldValueMasked: oldMasked as Prisma.InputJsonValue | undefined,
            newValueMasked: newMasked as Prisma.InputJsonValue,
            changedBy: ctx.actorId,
            reason: item.reason ?? null,
          },
        });

        await this.audit.log(tx, {
          tenantId,
          actorId: ctx.actorId,
          actorType: ctx.actorType,
          action: 'tenant.config.update',
          entityType: 'TenantConfig',
          entityId: saved.id,
          before: existing ? { key: item.key, value: oldMasked, version: existing.version } : null,
          after: { key: item.key, value: newMasked, version: saved.version },
          reason: item.reason ?? null,
          metadata: { source: saved.source, effectiveAt },
        });

        results.push({
          key: saved.key,
          value: def.isSecret ? MASK : item.value,
          isSecret: def.isSecret,
          source: saved.source,
          version: saved.version,
          updatedAt: saved.updatedAt,
          effectiveAt: saved.effectiveAt,
        });
      }

      return { items: results, changedKeys: prepared.map((p) => p.def.key) };
    });

    this.events.emit(DomainEvents.TenantConfigChanged, {
      tenantId,
      actorId: ctx.actorId,
      keys: result.changedKeys,
    });

    return { items: result.items };
  }

  async history(tenantId: string, q: ListConfigHistoryQueryDto) {
    await this.assertTenantExists(tenantId);

    const where: Prisma.TenantConfigHistoryWhereInput = {
      tenantId,
      ...(q.key ? { key: q.key } : {}),
      ...(q.from || q.to
        ? {
            changedAt: {
              ...(q.from ? { gte: new Date(q.from) } : {}),
              ...(q.to ? { lte: new Date(q.to) } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.tenantConfigHistory.findMany({
        where,
        orderBy: { changedAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.tenantConfigHistory.count({ where }),
    ]);

    return { data, meta: { page: q.page, limit: q.limit, total } };
  }

  private async assertTenantExists(tenantId: string) {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!t) throw new NotFoundException('Tenant not found');
  }

  private assertNoDuplicateKeys(keys: string[]) {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) throw new BadRequestException(`Duplicate config key in request: ${k}`);
      seen.add(k);
    }
  }

  private assertEntitled(def: ConfigKeyDef, planFeatures: Record<string, unknown>) {
    if (!def.planFeature) return;
    const enabled = planFeatures[def.planFeature];
    if (enabled !== true) {
      throw new ConflictException(`Config key requires plan feature: ${def.planFeature}`);
    }
  }

  private assertValueValid(def: ConfigKeyDef, value: unknown) {
    const ok = (() => {
      switch (def.type) {
        case 'boolean':
          return typeof value === 'boolean';
        case 'string':
          return typeof value === 'string';
        case 'number':
          return typeof value === 'number' && Number.isFinite(value);
        case 'object':
          return typeof value === 'object' && value !== null && !Array.isArray(value);
        case 'string[]':
          return Array.isArray(value) && value.every((v) => typeof v === 'string');
        default:
          return false;
      }
    })();
    if (!ok) throw new BadRequestException(`Invalid value type for ${def.key}; expected ${def.type}`);
    if (def.allowedValues && !def.allowedValues.some((v) => JSON.stringify(v) === JSON.stringify(value))) {
      throw new BadRequestException(`Invalid value for ${def.key}`);
    }
  }

  private toStoredValue(value: unknown, def: ConfigKeyDef): unknown {
    if (!def.isSecret) return value;
    const plain = typeof value === 'string' ? value : JSON.stringify(value);
    return { __enc: true, v: this.crypto.encrypt(plain) };
  }

  private maskedValueForResponse(stored: unknown, def: ConfigKeyDef): unknown {
    if (def.isSecret) return MASK;
    return stored;
  }

  private maskedValueForHistory(stored: unknown, def: ConfigKeyDef): unknown {
    if (def.isSecret) return MASK;
    return stored as unknown;
  }
}

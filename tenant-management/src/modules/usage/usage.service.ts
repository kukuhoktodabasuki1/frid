import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UsageSource } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SUPPORTED_METRICS } from './usage.constants';
import { IngestUsageDto } from './dto/ingest-usage.dto';
import { UsageAlertsQueryDto } from './dto/usage-alerts-query.dto';
import { UsageExportDto } from './dto/usage-export.dto';
import { UsageHistoryQueryDto } from './dto/usage-history-query.dto';
import { UsageSummaryQueryDto } from './dto/usage-summary-query.dto';
import { UsageAlertsService } from './usage-alerts.service';

type AuthCtx = { actorId?: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly alerts: UsageAlertsService,
  ) {}

  async summary(tenantId: string, _q: UsageSummaryQueryDto) {
    const tenant = await this.getTenantWithSubscription(tenantId);
    const { periodStart, periodEnd } = this.resolveCurrentPeriod(tenant.subscription);

    const metrics = await this.prisma.tenantUsageMetric.findMany({
      where: { tenantId, periodStart: { gte: periodStart }, periodEnd: { lte: periodEnd } },
      orderBy: { recordedAt: 'desc' },
    });

    const latestByKey = new Map<string, (typeof metrics)[number]>();
    for (const m of metrics) if (!latestByKey.has(m.metricKey)) latestByKey.set(m.metricKey, m);

    const limits = (tenant.subscription?.effectiveLimits ?? {}) as Record<string, unknown>;
    const keys = Array.from(new Set([...Object.keys(limits), ...latestByKey.keys(), ...SUPPORTED_METRICS]));

    const items = keys.map((key) => {
      const row = latestByKey.get(key);
      const used = row ? Number(row.usedValue) : 0;
      const limitNum = this.num(limits[key]) ?? (row?.limitValue != null ? Number(row.limitValue) : null);
      const percent = limitNum && limitNum > 0 ? Math.round((used / limitNum) * 10000) / 100 : null;
      return {
        metricKey: key,
        usedValue: used,
        limitValue: limitNum,
        percentUsed: percent,
        status: this.usageStatus(percent),
        periodStart,
        periodEnd,
        source: row?.source ?? null,
        recordedAt: row?.recordedAt ?? null,
      };
    });

    return {
      tenantId,
      tenantStatus: tenant.status,
      periodStart,
      periodEnd,
      items,
    };
  }

  async history(tenantId: string, q: UsageHistoryQueryDto) {
    await this.assertTenantExists(tenantId);

    const where: Prisma.TenantUsageMetricWhereInput = {
      tenantId,
      ...(q.metricKey ? { metricKey: q.metricKey } : {}),
      ...(q.from || q.to
        ? {
            periodStart: { ...(q.from ? { gte: new Date(q.from) } : {}) },
            periodEnd: { ...(q.to ? { lte: new Date(q.to) } : {}) },
          }
        : {}),
    };

    const rows = await this.prisma.tenantUsageMetric.findMany({
      where,
      orderBy: [{ periodStart: 'asc' }, { recordedAt: 'asc' }],
      take: q.granularity === 'raw' ? 1000 : 5000,
    });

    if (q.granularity === 'raw') {
      return { tenantId, granularity: q.granularity, items: rows.map((r) => this.mapMetric(r)) };
    }

    const bucket = new Map<string, { metricKey: string; bucketStart: string; usedValue: number; limitValue: number | null; samples: number }>();
    for (const r of rows) {
      const bucketStart = this.bucketStart(r.periodStart, q.granularity).toISOString();
      const k = `${r.metricKey}:${bucketStart}`;
      const cur = bucket.get(k) ?? {
        metricKey: r.metricKey,
        bucketStart,
        usedValue: 0,
        limitValue: r.limitValue != null ? Number(r.limitValue) : null,
        samples: 0,
      };
      cur.usedValue = Math.max(cur.usedValue, Number(r.usedValue));
      if (r.limitValue != null) cur.limitValue = Number(r.limitValue);
      cur.samples += 1;
      bucket.set(k, cur);
    }

    return {
      tenantId,
      granularity: q.granularity,
      items: Array.from(bucket.values()).sort((a, b) => a.bucketStart.localeCompare(b.bucketStart)),
    };
  }

  async listAlerts(tenantId: string, q: UsageAlertsQueryDto) {
    await this.assertTenantExists(tenantId);
    return this.prisma.tenantUsageAlert.findMany({
      where: { tenantId, ...(q.status ? { status: q.status } : {}) },
      orderBy: { triggeredAt: 'desc' },
      take: 200,
    });
  }

  async export(tenantId: string, dto: UsageExportDto, ctx: AuthCtx) {
    await this.assertTenantExists(tenantId);
    const jobId = randomUUID();

    await this.audit.log(this.prisma, {
      tenantId,
      actorId: ctx.actorId ?? null,
      actorType: ctx.actorType,
      action: 'tenant.usage.export.requested',
      entityType: 'TenantUsageMetric',
      entityId: tenantId,
      metadata: { jobId, ...dto },
    });

    // TODO: enqueue export job to object storage/CSV pipeline.
    return { jobId, status: 'queued', tenantId, format: dto.format ?? 'csv' };
  }

  async ingest(tenantId: string, dto: IngestUsageDto, ctx: AuthCtx) {
    if (!SUPPORTED_METRICS.includes(dto.metricKey as any)) {
      throw new BadRequestException(`Unsupported metricKey: ${dto.metricKey}`);
    }
    const periodStart = new Date(dto.periodStart);
    const periodEnd = new Date(dto.periodEnd);
    if (!(periodStart < periodEnd)) throw new BadRequestException('periodStart must be before periodEnd');

    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: true },
      });
      if (!tenant) throw new NotFoundException('Tenant not found');

      const limits = (tenant.subscription?.effectiveLimits ?? {}) as Record<string, unknown>;
      const limitValue = dto.limitValue ?? this.num(limits[dto.metricKey]) ?? null;
      const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
      const source = dto.source ?? UsageSource.AGGREGATED;

      const metric = await tx.tenantUsageMetric.upsert({
        where: {
          usage_ingest_idempotency: {
            tenantId,
            metricKey: dto.metricKey,
            periodStart,
            periodEnd,
            source,
          },
        },
        create: {
          tenantId,
          metricKey: dto.metricKey,
          periodStart,
          periodEnd,
          usedValue: new Prisma.Decimal(dto.usedValue),
          limitValue: limitValue != null ? new Prisma.Decimal(limitValue) : null,
          source,
          recordedAt,
        },
        update: {
          usedValue: new Prisma.Decimal(dto.usedValue),
          limitValue: limitValue != null ? new Prisma.Decimal(limitValue) : null,
          recordedAt,
        },
      });

      const alertResult = await this.alerts.evaluate({
        db: tx,
        tenantId,
        metricKey: dto.metricKey,
        usedValue: dto.usedValue,
        limitValue,
        periodStart,
        periodEnd,
        now: recordedAt,
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId ?? null,
        actorType: ctx.actorType,
        action: 'tenant.usage.ingest',
        entityType: 'TenantUsageMetric',
        entityId: metric.id,
        after: {
          metricKey: dto.metricKey,
          usedValue: dto.usedValue,
          limitValue,
          periodStart,
          periodEnd,
          source,
        },
        metadata: { alert: alertResult },
      });

      return { metric: this.mapMetric(metric), alert: alertResult };
    });
  }

  private async assertTenantExists(tenantId: string) {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!t) throw new NotFoundException('Tenant not found');
  }

  private async getTenantWithSubscription(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  private resolveCurrentPeriod(subscription: { periodStart: Date; periodEnd: Date } | null | undefined) {
    if (subscription?.periodStart && subscription?.periodEnd) {
      return { periodStart: subscription.periodStart, periodEnd: subscription.periodEnd };
    }
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
    return { periodStart, periodEnd };
  }

  private usageStatus(percent: number | null) {
    if (percent == null) return 'unknown';
    if (percent >= 100) return 'exceeded';
    if (percent >= 80) return 'warning';
    return 'ok';
  }

  private bucketStart(d: Date, granularity: 'day' | 'month') {
    if (granularity === 'month') return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  private num(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
    return null;
  }

  private mapMetric(r: any) {
    return {
      id: r.id,
      tenantId: r.tenantId,
      metricKey: r.metricKey,
      periodStart: r.periodStart,
      periodEnd: r.periodEnd,
      usedValue: Number(r.usedValue),
      limitValue: r.limitValue != null ? Number(r.limitValue) : null,
      source: r.source,
      recordedAt: r.recordedAt,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AlertStatus, Prisma } from '@prisma/client';
import { DomainEvents } from '../events/domain-events';
import { DEFAULT_ALERT_THRESHOLDS } from './usage.constants';

type Db = Prisma.TransactionClient;

@Injectable()
export class UsageAlertsService {
  constructor(private readonly events: EventEmitter2) {}

  async evaluate(params: {
    db: Db;
    tenantId: string;
    metricKey: string;
    usedValue: number;
    limitValue?: number | null;
    periodStart: Date;
    periodEnd: Date;
    now?: Date;
  }) {
    const { db, tenantId, metricKey, usedValue, limitValue, periodStart, periodEnd } = params;
    const now = params.now ?? new Date();
    if (limitValue == null || limitValue <= 0) return { percent: null as number | null, triggered: [] as any[] };

    const percent = (usedValue / limitValue) * 100;
    const triggered: any[] = [];

    for (const threshold of DEFAULT_ALERT_THRESHOLDS) {
      if (percent < threshold) continue;

      // Idempotent per tenant+metric+threshold+period (unique constraint in schema).
      const existing = await db.tenantUsageAlert.findUnique({
        where: {
          usage_alert_dedupe: {
            tenantId,
            metricKey,
            thresholdPercent: threshold,
            periodStart,
            periodEnd,
          },
        },
      });

      if (existing) {
        triggered.push(existing);
        continue;
      }

      const alert = await db.tenantUsageAlert.create({
        data: {
          tenantId,
          metricKey,
          thresholdPercent: threshold,
          periodStart,
          periodEnd,
          triggeredAt: now,
          status: AlertStatus.OPEN,
        },
      });

      triggered.push(alert);
      // Note: emitted inside the ingest transaction; for strict post-commit delivery use an outbox.
      this.events.emit(DomainEvents.UsageThresholdBreached, {
        tenantId,
        metricKey,
        thresholdPercent: threshold,
        usedValue,
        limitValue,
        periodStart,
        periodEnd,
      });
    }

    return { percent: Math.round(percent * 100) / 100, triggered };
  }
}

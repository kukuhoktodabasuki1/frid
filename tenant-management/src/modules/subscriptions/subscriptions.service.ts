import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BillingCycle, Prisma, SubscriptionStatus, TenantStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../events/domain-events';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { DowngradeSubscriptionDto } from './dto/downgrade-subscription.dto';
import { RenewSubscriptionDto } from './dto/renew-subscription.dto';
import { UpgradeSubscriptionDto } from './dto/upgrade-subscription.dto';
import { UpsertSubscriptionDto } from './dto/upsert-subscription.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };
type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  async listPlans() {
    return this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: [{ tier: 'asc' }, { name: 'asc' }],
    });
  }

  async getByTenant(tenantId: string) {
    await this.assertTenantExists(tenantId);
    const sub = await this.prisma.tenantSubscription.findUnique({
      where: { tenantId },
      include: { plan: true, pendingPlan: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    return sub;
  }

  async upsert(tenantId: string, dto: UpsertSubscriptionDto, ctx: AuthCtx) {
    const plan = await this.getActivePlan(dto.planId);
    const periodStart = dto.periodStart ? new Date(dto.periodStart) : new Date();
    const periodEnd = this.addCycle(periodStart, dto.billingCycle);

    const result = await this.prisma.$transaction(async (tx) => {
      await this.assertTenantMutable(tx, tenantId);
      const before = await tx.tenantSubscription.findUnique({ where: { tenantId } });

      const data = {
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        billingCycle: dto.billingCycle,
        periodStart,
        periodEnd,
        cancelAtPeriodEnd: false,
        effectiveLimits: plan.limits as Prisma.InputJsonValue,
        pendingPlanId: null,
        pendingChangeAt: null,
      };

      const after = before
        ? await tx.tenantSubscription.update({ where: { tenantId }, data, include: { plan: true, pendingPlan: true } })
        : await tx.tenantSubscription.create({ data: { tenantId, ...data }, include: { plan: true, pendingPlan: true } });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: before ? 'subscription.replace' : 'subscription.create',
        entityType: 'TenantSubscription',
        entityId: after.id,
        before: before ? this.snapshot(before) : null,
        after: this.snapshot(after),
      });

      return { after, action: before ? 'replace' : 'create' };
    });

    this.emitChanged(tenantId, ctx.actorId, result.action, result.after);
    return result.after;
  }

  async upgrade(tenantId: string, dto: UpgradeSubscriptionDto, ctx: AuthCtx) {
    const plan = await this.getActivePlan(dto.planId);

    const result = await this.prisma.$transaction(async (tx) => {
      await this.assertTenantMutable(tx, tenantId);
      const before = await this.requireSubscription(tx, tenantId);
      if (before.planId === dto.planId) throw new BadRequestException('Tenant is already on this plan');

      const applyNow = dto.effectiveNow !== false;
      const data: Prisma.TenantSubscriptionUpdateInput = applyNow
        ? {
            plan: { connect: { id: plan.id } },
            billingCycle: plan.billingCycle,
            effectiveLimits: plan.limits as Prisma.InputJsonValue,
            status: before.status === SubscriptionStatus.CANCELED ? SubscriptionStatus.ACTIVE : before.status,
            cancelAtPeriodEnd: false,
            pendingPlan: { disconnect: true },
            pendingChangeAt: null,
          }
        : {
            pendingPlan: { connect: { id: plan.id } },
            pendingChangeAt: before.periodEnd,
          };

      const after = await tx.tenantSubscription.update({
        where: { tenantId },
        data,
        include: { plan: true, pendingPlan: true },
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: applyNow ? 'subscription.upgrade' : 'subscription.upgrade.schedule',
        entityType: 'TenantSubscription',
        entityId: after.id,
        before: this.snapshot(before),
        after: this.snapshot(after),
        metadata: { newPlanId: plan.id, effectiveNow: applyNow },
      });

      return { after, action: applyNow ? 'upgrade' : 'upgrade_schedule' };
    });

    this.emitChanged(tenantId, ctx.actorId, result.action, result.after);
    return result.after;
  }

  async downgrade(tenantId: string, dto: DowngradeSubscriptionDto, ctx: AuthCtx) {
    const plan = await this.getActivePlan(dto.planId);

    const result = await this.prisma.$transaction(async (tx) => {
      await this.assertTenantMutable(tx, tenantId);
      const before = await this.requireSubscription(tx, tenantId);
      if (before.planId === dto.planId) throw new BadRequestException('Tenant is already on this plan');

      await this.assertWithinLimits(tx, tenantId, plan.limits as Record<string, unknown>);

      const applyNow = dto.effectiveAt === 'now';
      const data: Prisma.TenantSubscriptionUpdateInput = applyNow
        ? {
            plan: { connect: { id: plan.id } },
            billingCycle: plan.billingCycle,
            effectiveLimits: plan.limits as Prisma.InputJsonValue,
            pendingPlan: { disconnect: true },
            pendingChangeAt: null,
          }
        : {
            pendingPlan: { connect: { id: plan.id } },
            pendingChangeAt: before.periodEnd,
          };

      const after = await tx.tenantSubscription.update({
        where: { tenantId },
        data,
        include: { plan: true, pendingPlan: true },
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: applyNow ? 'subscription.downgrade' : 'subscription.downgrade.schedule',
        entityType: 'TenantSubscription',
        entityId: after.id,
        before: this.snapshot(before),
        after: this.snapshot(after),
        metadata: { newPlanId: plan.id, effectiveAt: dto.effectiveAt },
      });

      return { after, action: applyNow ? 'downgrade' : 'downgrade_schedule' };
    });

    this.emitChanged(tenantId, ctx.actorId, result.action, result.after);
    return result.after;
  }

  async cancel(tenantId: string, dto: CancelSubscriptionDto, ctx: AuthCtx) {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.assertTenantMutable(tx, tenantId);
      const before = await this.requireSubscription(tx, tenantId);
      const atPeriodEnd = dto.atPeriodEnd !== false;

      if (before.status === SubscriptionStatus.CANCELED && before.cancelAtPeriodEnd === atPeriodEnd) {
        return { after: before, action: atPeriodEnd ? 'cancel_scheduled' : 'cancel_immediate', noop: true };
      }

      const after = await tx.tenantSubscription.update({
        where: { tenantId },
        data: atPeriodEnd
          ? { cancelAtPeriodEnd: true, pendingPlanId: null, pendingChangeAt: null }
          : { status: SubscriptionStatus.CANCELED, cancelAtPeriodEnd: false, pendingPlanId: null, pendingChangeAt: null },
        include: { plan: true, pendingPlan: true },
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: atPeriodEnd ? 'subscription.cancel.scheduled' : 'subscription.cancel.immediate',
        entityType: 'TenantSubscription',
        entityId: after.id,
        before: this.snapshot(before),
        after: this.snapshot(after),
        reason: dto.reason ?? null,
      });

      return { after, action: atPeriodEnd ? 'cancel_scheduled' : 'cancel_immediate', noop: false };
    });

    if (!result.noop) this.emitChanged(tenantId, ctx.actorId, result.action, result.after);
    return result.after;
  }

  async renew(tenantId: string, dto: RenewSubscriptionDto, ctx: AuthCtx) {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.assertTenantMutable(tx, tenantId);
      const before = await this.requireSubscription(tx, tenantId, { plan: true, pendingPlan: true });

      const now = new Date();
      const shouldApplyPending = !!before.pendingPlanId && !!before.pendingChangeAt && before.pendingChangeAt <= now;
      const planToUse = shouldApplyPending && before.pendingPlan ? before.pendingPlan : before.plan;
      const base = before.periodEnd > now ? before.periodEnd : now;
      const newPeriodEnd = this.addCycle(base, planToUse.billingCycle);

      const after = await tx.tenantSubscription.update({
        where: { tenantId },
        data: {
          planId: planToUse.id,
          billingCycle: planToUse.billingCycle,
          effectiveLimits: planToUse.limits as Prisma.InputJsonValue,
          status: SubscriptionStatus.ACTIVE,
          periodStart: before.periodEnd > now ? before.periodStart : now,
          periodEnd: newPeriodEnd,
          cancelAtPeriodEnd: false,
          pendingPlanId: null,
          pendingChangeAt: null,
        },
        include: { plan: true, pendingPlan: true },
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: 'subscription.renew',
        entityType: 'TenantSubscription',
        entityId: after.id,
        before: this.snapshot(before),
        after: this.snapshot(after),
        metadata: { billingReference: dto.billingReference ?? null, appliedPendingPlan: shouldApplyPending },
      });

      return { after, action: 'renew' as const };
    });

    this.emitChanged(tenantId, ctx.actorId, result.action, result.after);
    return result.after;
  }

  private emitChanged(tenantId: string, actorId: string, action: string, sub: any) {
    this.events.emit(DomainEvents.SubscriptionChanged, {
      tenantId,
      actorId,
      action,
      subscriptionId: sub.id,
      planId: sub.planId,
      effectiveLimits: sub.effectiveLimits,
    });
  }

  private async getActivePlan(planId: string) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) throw new BadRequestException('Invalid or inactive planId');
    return plan;
  }

  private async assertTenantExists(tenantId: string) {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!t) throw new NotFoundException('Tenant not found');
  }

  private async assertTenantMutable(db: Db, tenantId: string) {
    const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true, status: true } });
    if (!tenant) throw new NotFoundException('Tenant not found');
    if (tenant.status === TenantStatus.DEACTIVATED) {
      throw new ConflictException('Deactivated tenant cannot change subscription');
    }
    return tenant;
  }

  private async requireSubscription(db: Db, tenantId: string, include?: Prisma.TenantSubscriptionInclude) {
    const sub = await (db as Prisma.TransactionClient).tenantSubscription.findUnique({
      where: { tenantId },
      ...(include ? { include } : {}),
    } as any);
    if (!sub) throw new NotFoundException('Subscription not found');
    return sub as any;
  }

  private async assertWithinLimits(db: Db, tenantId: string, newLimits: Record<string, unknown>) {
    const rows = await (db as Prisma.TransactionClient).tenantUsageMetric.findMany({
      where: { tenantId },
      orderBy: { recordedAt: 'desc' },
      take: 200,
    });

    const latestByMetric = new Map<string, number>();
    for (const r of rows) {
      if (!latestByMetric.has(r.metricKey)) latestByMetric.set(r.metricKey, Number(r.usedValue));
    }

    const violations: string[] = [];
    for (const [key, rawLimit] of Object.entries(newLimits || {})) {
      const limit = typeof rawLimit === 'number' ? rawLimit : Number(rawLimit);
      const used = latestByMetric.get(key);
      if (used !== undefined && Number.isFinite(limit) && used > limit) {
        violations.push(`${key}: used ${used} > new limit ${limit}`);
      }
    }

    if (violations.length) {
      throw new ConflictException({
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        message: 'Downgrade blocked: usage exceeds new plan limits',
        details: { violations },
      });
    }
  }

  private addCycle(start: Date, cycle: BillingCycle): Date {
    const d = new Date(start);
    if (cycle === BillingCycle.YEARLY) d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
    return d;
  }

  private snapshot(sub: any) {
    return {
      id: sub.id,
      tenantId: sub.tenantId,
      planId: sub.planId,
      status: sub.status,
      billingCycle: sub.billingCycle,
      periodStart: sub.periodStart,
      periodEnd: sub.periodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      effectiveLimits: sub.effectiveLimits,
      pendingPlanId: sub.pendingPlanId ?? null,
      pendingChangeAt: sub.pendingChangeAt ?? null,
    };
  }
}

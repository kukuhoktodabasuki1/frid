import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, TenantStatus } from '@prisma/client';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../events/domain-events';
import { assertTransition } from './domain/tenant-status.machine';
import { ActivateTenantDto } from './dto/activate-tenant.dto';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { DeactivateTenantDto } from './dto/deactivate-tenant.dto';
import { ListTenantsQueryDto } from './dto/list-tenants-query.dto';
import { SuspendTenantDto } from './dto/suspend-tenant.dto';
import { UpdateTenantProfileDto } from './dto/update-tenant-profile.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  async create(dto: CreateTenantDto, ctx: AuthCtx) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: dto.planId } });
    if (!plan || !plan.isActive) throw new BadRequestException('Invalid planId');

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const now = new Date();
    const periodEnd = this.addCycle(now, plan.billingCycle);

    try {
      const tenant = await this.prisma.$transaction(async (tx) => {
        const created = await tx.tenant.create({
          data: {
            code: dto.code,
            name: dto.name,
            domain: dto.domain ?? null,
            primaryAdminName: dto.primaryAdmin.name,
            primaryAdminEmail: dto.primaryAdmin.email,
            status: TenantStatus.REGISTERED,
            metadata: (dto.config ?? {}) as Prisma.InputJsonValue,
            createdBy: ctx.actorId,
            invitations: {
              create: {
                email: dto.primaryAdmin.email,
                role: 'TENANT_ADMIN',
                tokenHash,
                expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
              },
            },
            subscription: {
              create: {
                planId: plan.id,
                status: 'TRIAL',
                billingCycle: plan.billingCycle,
                periodStart: now,
                periodEnd,
                effectiveLimits: plan.limits as Prisma.InputJsonValue,
              },
            },
            statusHistory: {
              create: {
                fromStatus: null,
                toStatus: TenantStatus.REGISTERED,
                actorId: ctx.actorId,
                reason: 'Tenant registered',
              },
            },
          },
        });

        await this.audit.log(tx, {
          tenantId: created.id,
          actorId: ctx.actorId,
          actorType: ctx.actorType,
          action: 'tenant.register',
          entityType: 'Tenant',
          entityId: created.id,
          after: { id: created.id, code: created.code, status: created.status, name: created.name },
        });

        return created;
      });

      // Emit after commit. Invite token is NOT emitted/persisted in plaintext.
      this.events.emit(DomainEvents.TenantRegistered, {
        tenantId: tenant.id,
        actorId: ctx.actorId,
        primaryAdminEmail: tenant.primaryAdminEmail,
      });

      return tenant;
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Tenant code/domain already exists');
      throw e;
    }
  }

  async findAll(q: ListTenantsQueryDto) {
    const where: Prisma.TenantWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { code: { contains: q.q, mode: 'insensitive' } },
              { primaryAdminEmail: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return { data, meta: { page: q.page, limit: q.limit, total } };
  }

  async findOne(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: { subscription: { include: { plan: true, pendingPlan: true } } },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  async updateProfile(
    id: string,
    dto: UpdateTenantProfileDto,
    ctx: AuthCtx,
    opts?: { allowLimitedOnly?: boolean },
  ) {
    const before = await this.findOne(id);
    if (before.status === TenantStatus.DEACTIVATED) {
      throw new ConflictException('Deactivated tenant cannot be modified');
    }

    const data: Prisma.TenantUpdateInput = opts?.allowLimitedOnly
      ? {
          ...(dto.primaryAdminName !== undefined ? { primaryAdminName: dto.primaryAdminName } : {}),
          ...(dto.primaryAdminEmail !== undefined ? { primaryAdminEmail: dto.primaryAdminEmail } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.brandingLogoUrl !== undefined ? { brandingLogoUrl: dto.brandingLogoUrl } : {}),
        }
      : {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.domain !== undefined ? { domain: dto.domain } : {}),
          ...(dto.primaryAdminName !== undefined ? { primaryAdminName: dto.primaryAdminName } : {}),
          ...(dto.primaryAdminEmail !== undefined ? { primaryAdminEmail: dto.primaryAdminEmail } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.brandingLogoUrl !== undefined ? { brandingLogoUrl: dto.brandingLogoUrl } : {}),
          ...(dto.metadata !== undefined ? { metadata: dto.metadata as Prisma.InputJsonValue } : {}),
        };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const after = await tx.tenant.update({ where: { id }, data });
        await this.audit.log(tx, {
          tenantId: id,
          actorId: ctx.actorId,
          actorType: ctx.actorType,
          action: 'tenant.profile.update',
          entityType: 'Tenant',
          entityId: id,
          before: this.pickProfile(before),
          after: this.pickProfile(after),
        });
        return after;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Tenant domain already exists');
      throw e;
    }
  }

  async activate(id: string, dto: ActivateTenantDto, ctx: AuthCtx) {
    const tenant = await this.findOne(id);
    assertTransition(tenant.status, TenantStatus.ACTIVE);

    if (tenant.status === TenantStatus.SUSPENDED && !dto.reference) {
      throw new BadRequestException('reference is required when reactivating a suspended tenant');
    }
    if (!tenant.subscription) throw new ConflictException('Subscription is required before activation');
    if (['CANCELED', 'EXPIRED'].includes(tenant.subscription.status)) {
      throw new ConflictException('Subscription is not valid for activation');
    }

    const now = new Date();
    const isFirstActivation = tenant.status === TenantStatus.REGISTERED;

    const result = await this.prisma.$transaction(async (tx) => {
      const after = await tx.tenant.update({
        where: { id },
        data: {
          status: TenantStatus.ACTIVE,
          activatedAt: isFirstActivation ? tenant.activatedAt ?? now : tenant.activatedAt,
          reactivatedAt: tenant.status === TenantStatus.SUSPENDED ? now : tenant.reactivatedAt,
          suspendedAt: null,
          suspensionReason: null,
          suspensionCategory: null,
        },
      });

      await tx.tenantStatusHistory.create({
        data: {
          tenantId: id,
          fromStatus: tenant.status,
          toStatus: TenantStatus.ACTIVE,
          actorId: ctx.actorId,
          reference: dto.reference ?? null,
          reason: isFirstActivation ? 'Initial activation' : 'Reactivated',
        },
      });

      await this.audit.log(tx, {
        tenantId: id,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: isFirstActivation ? 'tenant.activate' : 'tenant.reactivate',
        entityType: 'Tenant',
        entityId: id,
        before: { status: tenant.status },
        after: { status: after.status },
        reason: dto.reference ?? null,
      });

      return { after, fromStatus: tenant.status, isFirstActivation };
    });

    this.events.emit(isFirstActivation ? DomainEvents.TenantActivated : DomainEvents.TenantReactivated, {
      tenantId: id,
      actorId: ctx.actorId,
      fromStatus: result.fromStatus,
      toStatus: TenantStatus.ACTIVE,
      isFirstActivation: result.isFirstActivation,
      reason: dto.reference ?? null,
    });

    return result.after;
  }

  async suspend(id: string, dto: SuspendTenantDto, ctx: AuthCtx) {
    const tenant = await this.findOne(id);
    assertTransition(tenant.status, TenantStatus.SUSPENDED);

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const after = await tx.tenant.update({
        where: { id },
        data: {
          status: TenantStatus.SUSPENDED,
          suspendedAt: now,
          suspensionReason: dto.reason,
          suspensionCategory: dto.category,
        },
      });

      await tx.tenantStatusHistory.create({
        data: {
          tenantId: id,
          fromStatus: tenant.status,
          toStatus: TenantStatus.SUSPENDED,
          actorId: ctx.actorId,
          reason: dto.reason,
          category: dto.category,
        },
      });

      await this.audit.log(tx, {
        tenantId: id,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: 'tenant.suspend',
        entityType: 'Tenant',
        entityId: id,
        before: { status: tenant.status },
        after: { status: after.status, reason: dto.reason, category: dto.category },
        reason: dto.reason,
      });

      return { after, fromStatus: tenant.status };
    });

    this.events.emit(DomainEvents.TenantSuspended, {
      tenantId: id,
      actorId: ctx.actorId,
      fromStatus: result.fromStatus,
      toStatus: TenantStatus.SUSPENDED,
      reason: dto.reason,
    });

    return result.after;
  }

  async deactivate(id: string, dto: DeactivateTenantDto, ctx: AuthCtx) {
    const tenant = await this.findOne(id);
    assertTransition(tenant.status, TenantStatus.DEACTIVATED);
    if (dto.confirmName !== tenant.name) {
      throw new BadRequestException('confirmName does not match tenant name');
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const after = await tx.tenant.update({
        where: { id },
        data: {
          status: TenantStatus.DEACTIVATED,
          deactivatedAt: now,
          deactivationReason: dto.reason,
          dataHandlingPolicy: dto.dataHandlingPolicy,
        },
      });

      if (tenant.subscription) {
        await tx.tenantSubscription.update({
          where: { tenantId: id },
          data: { status: 'CANCELED', cancelAtPeriodEnd: false, pendingPlanId: null, pendingChangeAt: null },
        });
      }

      await tx.tenantStatusHistory.create({
        data: {
          tenantId: id,
          fromStatus: tenant.status,
          toStatus: TenantStatus.DEACTIVATED,
          actorId: ctx.actorId,
          reason: dto.reason,
        },
      });

      await this.audit.log(tx, {
        tenantId: id,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: 'tenant.deactivate',
        entityType: 'Tenant',
        entityId: id,
        before: { status: tenant.status },
        after: { status: after.status, dataHandlingPolicy: dto.dataHandlingPolicy },
        reason: dto.reason,
      });

      return { after, fromStatus: tenant.status };
    });

    this.events.emit(DomainEvents.TenantDeactivated, {
      tenantId: id,
      actorId: ctx.actorId,
      fromStatus: result.fromStatus,
      toStatus: TenantStatus.DEACTIVATED,
      reason: dto.reason,
      dataHandlingPolicy: dto.dataHandlingPolicy,
    });

    return result.after;
  }

  async getStatusHistory(tenantId: string) {
    await this.findOne(tenantId);
    return this.prisma.tenantStatusHistory.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private pickProfile(t: any) {
    const {
      id,
      code,
      name,
      domain,
      primaryAdminName,
      primaryAdminEmail,
      phone,
      address,
      brandingLogoUrl,
      status,
      metadata,
    } = t;
    return { id, code, name, domain, primaryAdminName, primaryAdminEmail, phone, address, brandingLogoUrl, status, metadata };
  }

  private addCycle(start: Date, cycle: 'MONTHLY' | 'YEARLY'): Date {
    const d = new Date(start);
    if (cycle === 'YEARLY') d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
    return d;
  }
}

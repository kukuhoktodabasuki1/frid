import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BranchStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrganizationService } from '../organization/organization.service';
import { assertBranchTransition } from './domain/branch-status.machine';
import { ChangeBranchStatusDto } from './dto/change-branch-status.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { ListBranchesQueryDto } from './dto/list-branches-query.dto';
import { SetBranchOperatingHoursDto, UpdateBranchDto } from './dto/update-branch.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly orgService: OrganizationService,
  ) {}

  async create(tenantId: string, dto: CreateBranchDto, ctx: AuthCtx) {
    const org = await this.orgService.getOrThrowByTenant(tenantId);
    this.orgService.validateTimezone(dto.timezone);
    this.orgService.validateOperatingHours(dto.operatingHours);

    const existingCount = await this.prisma.branch.count({ where: { organizationId: org.id } });
    const isFirst = existingCount === 0;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.create({
          data: {
            organizationId: org.id,
            code: dto.code,
            name: dto.name,
            status: BranchStatus.ACTIVE,
            isMain: isFirst ? true : (dto.isMain ?? false),
            timezone: dto.timezone ?? org.defaultTimezone,
            email: dto.email ?? null,
            phone: dto.phone ?? null,
            contactPerson: dto.contactPerson ?? null,
            addressLine: dto.addressLine ?? null,
            city: dto.city ?? null,
            province: dto.province ?? null,
            postalCode: dto.postalCode ?? null,
            country: dto.country ?? org.country ?? 'ID',
            latitude: dto.latitude as any,
            longitude: dto.longitude as any,
            operatingHours: (dto.operatingHours ?? org.defaultOperatingHours ?? []) as Prisma.InputJsonValue,
            metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
            createdBy: ctx.actorId,
            updatedBy: ctx.actorId,
          },
        });

        if (branch.isMain) {
          await tx.branch.updateMany({
            where: { organizationId: org.id, id: { not: branch.id }, isMain: true },
            data: { isMain: false },
          });
        }

        await this.audit.log(tx, {
          tenantId,
          actorId: ctx.actorId,
          actorType: ctx.actorType,
          action: 'branch.create',
          entityType: 'Branch',
          entityId: branch.id,
          after: this.snapshot(branch),
        });
        return branch;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Branch code already exists in this organization');
      throw e;
    }
  }

  async findAll(tenantId: string, q: ListBranchesQueryDto) {
    const org = await this.orgService.getOrThrowByTenant(tenantId);
    const where: Prisma.BranchWhereInput = {
      organizationId: org.id,
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { code: { contains: q.q, mode: 'insensitive' } },
              { city: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({ where, skip: (q.page - 1) * q.limit, take: q.limit, orderBy: [{ isMain: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.branch.count({ where }),
    ]);
    return { data, meta: { page: q.page, limit: q.limit, total } };
  }

  async findOne(tenantId: string, branchId: string) {
    const org = await this.orgService.getOrThrowByTenant(tenantId);
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId: org.id } });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  async update(tenantId: string, branchId: string, dto: UpdateBranchDto, ctx: AuthCtx, opts?: { allowLimitedOnly?: boolean }) {
    const before = await this.findOne(tenantId, branchId);
    if (before.status === BranchStatus.CLOSED) throw new ConflictException('Closed branch cannot be modified');
    this.orgService.validateTimezone(dto.timezone);
    this.orgService.validateOperatingHours(dto.operatingHours);

    if (opts?.allowLimitedOnly) {
      // Branch admin: limited fields only
      const allowed: Prisma.BranchUpdateInput = {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.contactPerson !== undefined ? { contactPerson: dto.contactPerson } : {}),
        ...(dto.addressLine !== undefined ? { addressLine: dto.addressLine } : {}),
        ...(dto.city !== undefined ? { city: dto.city } : {}),
        ...(dto.province !== undefined ? { province: dto.province } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
        ...(dto.country !== undefined ? { country: dto.country } : {}),
        ...(dto.operatingHours !== undefined ? { operatingHours: dto.operatingHours as unknown as Prisma.InputJsonValue } : {}),
        ...(dto.metadata !== undefined ? { metadata: dto.metadata as Prisma.InputJsonValue } : {}),
        updatedBy: ctx.actorId,
      };
      return this.persistUpdate(tenantId, before, allowed, ctx);
    }

    const data: Prisma.BranchUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.isMain !== undefined ? { isMain: dto.isMain } : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      ...(dto.email !== undefined ? { email: dto.email } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.contactPerson !== undefined ? { contactPerson: dto.contactPerson } : {}),
      ...(dto.addressLine !== undefined ? { addressLine: dto.addressLine } : {}),
      ...(dto.city !== undefined ? { city: dto.city } : {}),
      ...(dto.province !== undefined ? { province: dto.province } : {}),
      ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
      ...(dto.country !== undefined ? { country: dto.country } : {}),
      ...(dto.latitude !== undefined ? { latitude: dto.latitude as any } : {}),
      ...(dto.longitude !== undefined ? { longitude: dto.longitude as any } : {}),
      ...(dto.operatingHours !== undefined ? { operatingHours: dto.operatingHours as unknown as Prisma.InputJsonValue } : {}),
      ...(dto.metadata !== undefined ? { metadata: dto.metadata as Prisma.InputJsonValue } : {}),
      updatedBy: ctx.actorId,
    };
    return this.persistUpdate(tenantId, before, data, ctx);
  }

  private async persistUpdate(tenantId: string, before: any, data: Prisma.BranchUpdateInput, ctx: AuthCtx) {
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.branch.update({ where: { id: before.id }, data });
      if (after.isMain) {
        await tx.branch.updateMany({ where: { organizationId: before.organizationId, id: { not: after.id }, isMain: true }, data: { isMain: false } });
      }
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'branch.update', entityType: 'Branch', entityId: after.id,
        before: this.snapshot(before), after: this.snapshot(after),
      });
      return after;
    });
  }

  async setOperatingHours(tenantId: string, branchId: string, dto: SetBranchOperatingHoursDto, ctx: AuthCtx) {
    const before = await this.findOne(tenantId, branchId);
    if (before.status === BranchStatus.CLOSED) throw new ConflictException('Closed branch cannot be modified');
    this.orgService.validateOperatingHours(dto.operatingHours);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.branch.update({
        where: { id: branchId },
        data: { operatingHours: dto.operatingHours as unknown as Prisma.InputJsonValue, updatedBy: ctx.actorId },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'branch.operating_hours.update', entityType: 'Branch', entityId: after.id,
        before: { operatingHours: before.operatingHours }, after: { operatingHours: after.operatingHours },
      });
      return after;
    });
  }

  async changeStatus(tenantId: string, branchId: string, dto: ChangeBranchStatusDto, ctx: AuthCtx) {
    const branch = await this.findOne(tenantId, branchId);
    if (branch.status === dto.status) return branch; // idempotent
    assertBranchTransition(branch.status, dto.status);

    if ((dto.status === BranchStatus.INACTIVE || dto.status === BranchStatus.CLOSED) && !dto.reason) {
      throw new BadRequestException('reason is required when deactivating or closing a branch');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.status === BranchStatus.INACTIVE || dto.status === BranchStatus.CLOSED) {
        const activeCount = await tx.branch.count({ where: { organizationId: branch.organizationId, status: BranchStatus.ACTIVE } });
        if (activeCount <= 1 && branch.status === BranchStatus.ACTIVE) {
          throw new ConflictException('Cannot deactivate/close the last active branch');
        }
        // If closing/deactivating, end active staff assignments
        const now = new Date();
        await tx.branchStaffAssignment.updateMany({
          where: { branchId, status: 'ACTIVE' },
          data: { status: 'ENDED', endDate: now, endedBy: ctx.actorId },
        });
      }

      const after = await tx.branch.update({
        where: { id: branchId },
        data: {
          status: dto.status,
          statusReason: dto.reason ?? null,
          closedAt: dto.status === BranchStatus.CLOSED ? new Date() : branch.closedAt,
          updatedBy: ctx.actorId,
        },
      });

      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'branch.status.change', entityType: 'Branch', entityId: branchId,
        before: { status: branch.status }, after: { status: after.status }, reason: dto.reason ?? null,
      });
      return after;
    });
  }

  private snapshot(b: any) {
    const { id, organizationId, code, name, status, isMain, timezone, email, phone, contactPerson, addressLine, city, province, postalCode, country, operatingHours, metadata } = b;
    return { id, organizationId, code, name, status, isMain, timezone, email, phone, contactPerson, addressLine, city, province, postalCode, country, operatingHours, metadata };
  }
}

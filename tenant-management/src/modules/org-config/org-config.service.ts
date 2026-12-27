import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AcademicPeriodStatus, AcademicYearStatus, HolidayScope, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrganizationService } from '../organization/organization.service';
import { BranchesService } from '../branches/branches.service';
import {
  CreateAcademicPeriodDto, CreateAcademicYearDto, CreateHolidayDto, SetDefaultOperatingHoursDto, SetDefaultTimezoneDto,
  UpdateAcademicPeriodStatusDto, UpdateAcademicYearStatusDto, UpdateHolidayDto, UpsertPolicyDto,
} from './dto/org-config.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class OrgConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly orgs: OrganizationService,
    private readonly branches: BranchesService,
  ) {}

  // ---------- Academic years ----------
  async listAcademicYears(tenantId: string) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    return this.prisma.academicYear.findMany({ where: { organizationId: org.id }, include: { periods: { orderBy: { startDate: 'asc' } } }, orderBy: { startDate: 'desc' } });
  }

  async createAcademicYear(tenantId: string, dto: CreateAcademicYearDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    this.assertDateRange(startDate, endDate, 'Academic year');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.academicYear.create({
          data: { organizationId: org.id, name: dto.name, startDate, endDate, status: AcademicYearStatus.PLANNED, createdBy: ctx.actorId, updatedBy: ctx.actorId },
        });
        await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'academic_year.create', entityType: 'AcademicYear', entityId: created.id, after: created });
        return created;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Academic year name already exists for this organization');
      throw e;
    }
  }

  async setAcademicYearStatus(tenantId: string, yearId: string, dto: UpdateAcademicYearStatusDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const before = await this.prisma.academicYear.findFirst({ where: { id: yearId, organizationId: org.id } });
    if (!before) throw new NotFoundException('Academic year not found');
    if (before.status === dto.status) return before;
    if (before.status === AcademicYearStatus.ARCHIVED) throw new ConflictException('Archived academic year cannot be changed');

    return this.prisma.$transaction(async (tx) => {
      if (dto.status === AcademicYearStatus.ACTIVE) {
        await tx.academicYear.updateMany({ where: { organizationId: org.id, status: AcademicYearStatus.ACTIVE, id: { not: yearId } }, data: { status: AcademicYearStatus.ARCHIVED, updatedBy: ctx.actorId } });
      }
      const after = await tx.academicYear.update({ where: { id: yearId }, data: { status: dto.status, updatedBy: ctx.actorId } });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'academic_year.status.change', entityType: 'AcademicYear', entityId: yearId, before: { status: before.status }, after: { status: after.status }, reason: dto.reason ?? null });
      return after;
    });
  }

  // ---------- Academic periods ----------
  async createAcademicPeriod(tenantId: string, yearId: string, dto: CreateAcademicPeriodDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const year = await this.prisma.academicYear.findFirst({ where: { id: yearId, organizationId: org.id } });
    if (!year) throw new NotFoundException('Academic year not found');
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    this.assertDateRange(startDate, endDate, 'Academic period');
    if (startDate < year.startDate || endDate > year.endDate) {
      throw new BadRequestException('Academic period must fall within the academic year range');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.academicPeriod.create({
          data: { academicYearId: yearId, name: dto.name, startDate, endDate, status: AcademicPeriodStatus.PLANNED, createdBy: ctx.actorId, updatedBy: ctx.actorId },
        });
        await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'academic_period.create', entityType: 'AcademicPeriod', entityId: created.id, after: created });
        return created;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Academic period name already exists for this academic year');
      throw e;
    }
  }

  async setAcademicPeriodStatus(tenantId: string, yearId: string, periodId: string, dto: UpdateAcademicPeriodStatusDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const year = await this.prisma.academicYear.findFirst({ where: { id: yearId, organizationId: org.id }, select: { id: true } });
    if (!year) throw new NotFoundException('Academic year not found');
    const before = await this.prisma.academicPeriod.findFirst({ where: { id: periodId, academicYearId: yearId } });
    if (!before) throw new NotFoundException('Academic period not found');
    if (before.status === dto.status) return before;
    if (before.status === AcademicPeriodStatus.CLOSED) throw new ConflictException('Closed academic period cannot be changed');

    return this.prisma.$transaction(async (tx) => {
      if (dto.status === AcademicPeriodStatus.ACTIVE) {
        await tx.academicPeriod.updateMany({ where: { academicYearId: yearId, status: AcademicPeriodStatus.ACTIVE, id: { not: periodId } }, data: { status: AcademicPeriodStatus.CLOSED, updatedBy: ctx.actorId } });
      }
      const after = await tx.academicPeriod.update({ where: { id: periodId }, data: { status: dto.status, updatedBy: ctx.actorId } });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'academic_period.status.change', entityType: 'AcademicPeriod', entityId: periodId, before: { status: before.status }, after: { status: after.status } });
      return after;
    });
  }

  // ---------- Holidays ----------
  async listHolidays(tenantId: string, branchId?: string) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    return this.prisma.holiday.findMany({
      where: { organizationId: org.id, ...(branchId ? { OR: [{ scope: HolidayScope.ORGANIZATION }, { branchId }] } : {}) },
      orderBy: [{ startDate: 'asc' }],
    });
  }

  async createHoliday(tenantId: string, dto: CreateHolidayDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    if (dto.scope === HolidayScope.BRANCH) {
      if (!dto.branchId) throw new BadRequestException('branchId is required for BRANCH holiday');
      await this.branches.findOne(tenantId, dto.branchId);
    }
    if (dto.scope === HolidayScope.ORGANIZATION && dto.branchId) {
      throw new BadRequestException('branchId must not be provided for ORGANIZATION holiday');
    }
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    this.assertDateRange(startDate, endDate, 'Holiday');

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.holiday.create({
        data: {
          organizationId: org.id,
          branchId: dto.scope === HolidayScope.BRANCH ? (dto.branchId ?? null) : null,
          scope: dto.scope,
          name: dto.name,
          startDate,
          endDate,
          isRecurringYearly: dto.isRecurringYearly ?? false,
          note: dto.note ?? null,
          createdBy: ctx.actorId,
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'holiday.create', entityType: 'Holiday', entityId: created.id, after: created });
      return created;
    });
  }

  async updateHoliday(tenantId: string, holidayId: string, dto: UpdateHolidayDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const before = await this.prisma.holiday.findFirst({ where: { id: holidayId, organizationId: org.id } });
    if (!before) throw new NotFoundException('Holiday not found');
    const startDate = dto.startDate ? new Date(dto.startDate) : before.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : before.endDate;
    this.assertDateRange(startDate, endDate, 'Holiday');
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.holiday.update({
        where: { id: holidayId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.startDate !== undefined ? { startDate } : {}),
          ...(dto.endDate !== undefined ? { endDate } : {}),
          ...(dto.isRecurringYearly !== undefined ? { isRecurringYearly: dto.isRecurringYearly } : {}),
          ...(dto.note !== undefined ? { note: dto.note } : {}),
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'holiday.update', entityType: 'Holiday', entityId: holidayId, before, after });
      return after;
    });
  }

  async deleteHoliday(tenantId: string, holidayId: string, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    const before = await this.prisma.holiday.findFirst({ where: { id: holidayId, organizationId: org.id } });
    if (!before) throw new NotFoundException('Holiday not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.holiday.delete({ where: { id: holidayId } });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'holiday.delete', entityType: 'Holiday', entityId: holidayId, before });
      return { deleted: true };
    });
  }

  // ---------- Policies ----------
  async listPolicies(tenantId: string) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    return this.prisma.organizationPolicy.findMany({ where: { organizationId: org.id }, orderBy: { key: 'asc' } });
  }

  async upsertPolicy(tenantId: string, key: string, dto: UpsertPolicyDto, ctx: AuthCtx) {
    const org = await this.orgs.getOrThrowByTenant(tenantId);
    if (!/^[a-z0-9._-]+$/.test(key)) throw new BadRequestException('Invalid policy key');
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.organizationPolicy.findUnique({ where: { org_policy_key_unique: { organizationId: org.id, key } } });
      const saved = await tx.organizationPolicy.upsert({
        where: { org_policy_key_unique: { organizationId: org.id, key } },
        create: { organizationId: org.id, key, value: dto.value as Prisma.InputJsonValue, version: 1, isActive: true, updatedBy: ctx.actorId },
        update: { value: dto.value as Prisma.InputJsonValue, version: { increment: 1 }, isActive: true, updatedBy: ctx.actorId },
      });
      await tx.organizationPolicyHistory.create({
        data: {
          policyId: saved.id, organizationId: org.id, key,
          oldValue: existing ? (existing.value as Prisma.InputJsonValue) : Prisma.DbNull,
          newValue: dto.value as Prisma.InputJsonValue,
          changedBy: ctx.actorId, reason: dto.reason ?? null,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: existing ? 'org_policy.update' : 'org_policy.create', entityType: 'OrganizationPolicy', entityId: saved.id,
        before: existing ? { key, value: existing.value, version: existing.version } : null,
        after: { key, value: saved.value, version: saved.version }, reason: dto.reason ?? null,
      });
      return saved;
    });
  }

  // ---------- Org-level defaults (timezone / operating hours / branding) ----------
  async setDefaultTimezone(tenantId: string, dto: SetDefaultTimezoneDto, ctx: AuthCtx) {
    this.orgs.validateTimezone(dto.defaultTimezone);
    const before = await this.orgs.getOrThrowByTenant(tenantId);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.organization.update({ where: { tenantId }, data: { defaultTimezone: dto.defaultTimezone, updatedBy: ctx.actorId } });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'organization.timezone.update', entityType: 'Organization', entityId: after.id, before: { defaultTimezone: before.defaultTimezone }, after: { defaultTimezone: after.defaultTimezone } });
      return after;
    });
  }

  async setDefaultOperatingHours(tenantId: string, dto: SetDefaultOperatingHoursDto, ctx: AuthCtx) {
    this.orgs.validateOperatingHours(dto.defaultOperatingHours);
    const before = await this.orgs.getOrThrowByTenant(tenantId);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.organization.update({ where: { tenantId }, data: { defaultOperatingHours: dto.defaultOperatingHours as Prisma.InputJsonValue, updatedBy: ctx.actorId } });
      await this.audit.log(tx, { tenantId, actorId: ctx.actorId, actorType: ctx.actorType, action: 'organization.operating_hours.update', entityType: 'Organization', entityId: after.id, before: { defaultOperatingHours: before.defaultOperatingHours }, after: { defaultOperatingHours: after.defaultOperatingHours } });
      return after;
    });
  }

  private assertDateRange(start: Date, end: Date, label: string) {
    if (isNaN(start.getTime()) || isNaN(end.getTime())) throw new BadRequestException(`${label} dates are invalid`);
    if (start > end) throw new BadRequestException(`${label} startDate must be <= endDate`);
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateBrandingDto, UpdateOrganizationDto } from './dto/update-organization.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async create(tenantId: string, dto: CreateOrganizationDto, ctx: AuthCtx) {
    await this.assertTenantExists(tenantId);
    this.validateTimezone(dto.defaultTimezone);
    this.validateOperatingHours(dto.defaultOperatingHours);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.organization.create({
          data: {
            tenantId,
            name: dto.name,
            legalName: dto.legalName ?? null,
            logoUrl: dto.logoUrl ?? null,
            email: dto.email ?? null,
            phone: dto.phone ?? null,
            whatsapp: dto.whatsapp ?? null,
            website: dto.website ?? null,
            contactPerson: dto.contactPerson ?? null,
            addressLine: dto.addressLine ?? null,
            city: dto.city ?? null,
            province: dto.province ?? null,
            postalCode: dto.postalCode ?? null,
            country: dto.country ?? 'ID',
            latitude: dto.latitude as any,
            longitude: dto.longitude as any,
            registrationNumber: dto.registrationNumber ?? null,
            businessType: dto.businessType ?? null,
            description: dto.description ?? null,
            defaultTimezone: dto.defaultTimezone ?? 'Asia/Jakarta',
            defaultOperatingHours: (dto.defaultOperatingHours ?? this.defaultHours()) as Prisma.InputJsonValue,
            branding: (dto.branding ?? {}) as Prisma.InputJsonValue,
            settings: (dto.settings ?? {}) as Prisma.InputJsonValue,
            createdBy: ctx.actorId,
            updatedBy: ctx.actorId,
          },
        });

        await this.audit.log(tx, {
          tenantId,
          actorId: ctx.actorId,
          actorType: ctx.actorType,
          action: 'organization.create',
          entityType: 'Organization',
          entityId: created.id,
          after: this.snapshot(created),
        });

        return created;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Organization profile already exists for this tenant');
      throw e;
    }
  }

  async getByTenant(tenantId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { tenantId },
      include: { _count: { select: { branches: true } } },
    });
    if (!org) throw new NotFoundException('Organization profile not found');
    return org;
  }

  async update(tenantId: string, dto: UpdateOrganizationDto, ctx: AuthCtx) {
    const before = await this.getByTenant(tenantId);
    this.validateTimezone(dto.defaultTimezone);
    this.validateOperatingHours(dto.defaultOperatingHours);

    return this.prisma.$transaction(async (tx) => {
      const after = await tx.organization.update({
        where: { tenantId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.legalName !== undefined ? { legalName: dto.legalName } : {}),
          ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp } : {}),
          ...(dto.website !== undefined ? { website: dto.website } : {}),
          ...(dto.contactPerson !== undefined ? { contactPerson: dto.contactPerson } : {}),
          ...(dto.addressLine !== undefined ? { addressLine: dto.addressLine } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(dto.province !== undefined ? { province: dto.province } : {}),
          ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
          ...(dto.country !== undefined ? { country: dto.country } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude as any } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude as any } : {}),
          ...(dto.registrationNumber !== undefined ? { registrationNumber: dto.registrationNumber } : {}),
          ...(dto.businessType !== undefined ? { businessType: dto.businessType } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.defaultTimezone !== undefined ? { defaultTimezone: dto.defaultTimezone } : {}),
          ...(dto.defaultOperatingHours !== undefined ? { defaultOperatingHours: dto.defaultOperatingHours as Prisma.InputJsonValue } : {}),
          ...(dto.branding !== undefined ? { branding: dto.branding as Prisma.InputJsonValue } : {}),
          ...(dto.settings !== undefined ? { settings: dto.settings as Prisma.InputJsonValue } : {}),
          updatedBy: ctx.actorId,
        },
      });

      await this.audit.log(tx, {
        tenantId,
        actorId: ctx.actorId,
        actorType: ctx.actorType,
        action: 'organization.update',
        entityType: 'Organization',
        entityId: after.id,
        before: this.snapshot(before),
        after: this.snapshot(after),
      });
      return after;
    });
  }

  async updateBranding(tenantId: string, dto: UpdateBrandingDto, ctx: AuthCtx) {
    const before = await this.getByTenant(tenantId);
    const current = (before.branding ?? {}) as Record<string, unknown>;
    const nextBranding = {
      ...current,
      ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
      ...(dto.primaryColor !== undefined ? { primaryColor: dto.primaryColor } : {}),
      ...(dto.secondaryColor !== undefined ? { secondaryColor: dto.secondaryColor } : {}),
    };
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.organization.update({
        where: { tenantId },
        data: {
          branding: nextBranding as Prisma.InputJsonValue,
          ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'organization.branding.update', entityType: 'Organization', entityId: after.id,
        before: { branding: before.branding, logoUrl: before.logoUrl },
        after: { branding: after.branding, logoUrl: after.logoUrl },
      });
      return after;
    });
  }

  async getOrThrowByTenant(tenantId: string) {
    const org = await this.prisma.organization.findUnique({ where: { tenantId } });
    if (!org) throw new NotFoundException('Organization profile not found');
    return org;
  }

  validateTimezone(tz?: string | null) {
    if (tz === undefined || tz === null) return;
    try {
      Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      throw new BadRequestException(`Invalid timezone: ${tz}`);
    }
  }

  validateOperatingHours(hours: any) {
    if (hours === undefined || hours === null) return;
    if (!Array.isArray(hours)) throw new BadRequestException('operatingHours must be an array');
    for (const h of hours) {
      if (typeof h?.dayOfWeek !== 'number' || h.dayOfWeek < 0 || h.dayOfWeek > 6) {
        throw new BadRequestException('operatingHours.dayOfWeek must be 0-6');
      }
      if (typeof h.isOpen !== 'boolean') throw new BadRequestException('operatingHours.isOpen must be boolean');
      if (h.isOpen) {
        if (!this.isHHmm(h.openTime) || !this.isHHmm(h.closeTime)) {
          throw new BadRequestException('operatingHours openTime/closeTime must be HH:mm');
        }
        if (h.openTime >= h.closeTime) {
          throw new BadRequestException('operatingHours openTime must be before closeTime');
        }
      }
    }
  }

  isHHmm(v: any) {
    return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  }

  defaultHours() {
    return [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, isOpen: true, openTime: '08:00', closeTime: '17:00' }))
      .concat([{ dayOfWeek: 6, isOpen: false, openTime: null, closeTime: null } as any, { dayOfWeek: 0, isOpen: false, openTime: null, closeTime: null } as any]);
  }

  private snapshot(org: any) {
    const { id, tenantId, name, legalName, logoUrl, email, phone, whatsapp, website, contactPerson, addressLine, city, province, postalCode, country, registrationNumber, businessType, description, defaultTimezone, defaultOperatingHours, branding, settings } = org;
    return { id, tenantId, name, legalName, logoUrl, email, phone, whatsapp, website, contactPerson, addressLine, city, province, postalCode, country, registrationNumber, businessType, description, defaultTimezone, defaultOperatingHours, branding, settings };
  }

  private async assertTenantExists(tenantId: string) {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!t) throw new NotFoundException('Tenant not found');
  }
}

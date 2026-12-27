import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Organization } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TenantOrgResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(tenantId: string): Promise<Organization> {
    const org = await this.prisma.organization.findUnique({ where: { tenantId } });
    if (!org) throw new NotFoundException('Organization profile not found for this tenant');
    return org;
  }

  async assertBranch(organizationId: string, branchId?: string | null): Promise<void> {
    if (!branchId) return;
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: { id: true },
    });
    if (!branch) throw new BadRequestException('Branch does not belong to this organization');
  }
}

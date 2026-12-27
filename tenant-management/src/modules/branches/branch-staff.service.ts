import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BranchStatus, Prisma, StaffAssignmentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BranchesService } from './branches.service';
import { CreateBranchStaffAssignmentDto, EndBranchStaffAssignmentDto } from './dto/branch-staff.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class BranchStaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly branches: BranchesService,
  ) {}

  async list(tenantId: string, branchId: string, status?: StaffAssignmentStatus) {
    await this.branches.findOne(tenantId, branchId);
    return this.prisma.branchStaffAssignment.findMany({
      where: { branchId, ...(status ? { status } : {}) },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async assign(tenantId: string, branchId: string, dto: CreateBranchStaffAssignmentDto, ctx: AuthCtx) {
    const branch = await this.branches.findOne(tenantId, branchId);
    if (branch.status !== BranchStatus.ACTIVE) {
      throw new ConflictException('Cannot assign staff to an inactive/closed branch');
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();
    const existing = await this.prisma.branchStaffAssignment.findFirst({
      where: { branchId, userId: dto.userId, role: dto.role, status: StaffAssignmentStatus.ACTIVE },
      select: { id: true },
    });
    if (existing) throw new ConflictException('Active staff assignment already exists for this user and role');

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.branchStaffAssignment.create({
        data: {
          branchId,
          userId: dto.userId,
          role: dto.role,
          startDate,
          notes: dto.notes ?? null,
          status: StaffAssignmentStatus.ACTIVE,
          createdBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'branch.staff.assign', entityType: 'BranchStaffAssignment', entityId: created.id,
        after: { branchId, userId: created.userId, role: created.role, status: created.status, startDate: created.startDate },
      });
      return created;
    });
  }

  async end(tenantId: string, branchId: string, assignmentId: string, dto: EndBranchStaffAssignmentDto, ctx: AuthCtx) {
    await this.branches.findOne(tenantId, branchId);
    const existing = await this.prisma.branchStaffAssignment.findFirst({ where: { id: assignmentId, branchId } });
    if (!existing) throw new NotFoundException('Staff assignment not found');
    if (existing.status === StaffAssignmentStatus.ENDED) return existing;

    const endDate = dto.endDate ? new Date(dto.endDate) : new Date();
    if (endDate < existing.startDate) throw new BadRequestException('endDate cannot be before startDate');

    return this.prisma.$transaction(async (tx) => {
      const after = await tx.branchStaffAssignment.update({
        where: { id: assignmentId },
        data: { status: StaffAssignmentStatus.ENDED, endDate, endedBy: ctx.actorId },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'branch.staff.end', entityType: 'BranchStaffAssignment', entityId: after.id,
        before: { status: existing.status, endDate: existing.endDate },
        after: { status: after.status, endDate: after.endDate },
        reason: dto.reason ?? null,
      });
      return after;
    });
  }
}

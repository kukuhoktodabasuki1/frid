import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeRole } from '../decorators/roles.decorator';

/**
 * Restricts branch-scoped roles to branches they are actively assigned to.
 * - BRANCH_MANAGER: always restricted to ACTIVE assignments (PRD 4.2).
 * - ADMIN / ACADEMIC_COORDINATOR / TUTOR / FINANCE: restricted when they hold
 *   any ACTIVE branch assignment; staff with no branch assignment are org-level.
 * - Platform & ORG_OWNER roles pass through (tenant/role guards still apply).
 *
 * Resolves branchId from route params: branchId, classroomId, assignmentId,
 * studentId, leadId, or enrollmentId.
 */
@Injectable()
export class BranchScopeGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    if (!user) return false;

    const role = normalizeRole(user.role);
    if (!role || !['BRANCH_MANAGER', 'ADMIN', 'ACADEMIC_COORDINATOR', 'TUTOR', 'FINANCE'].includes(role)) {
      return true;
    }

    const tenantId: string | undefined = req.params?.tenantId;
    const branchId = await this.resolveBranchId(req, tenantId);
    if (!branchId) return true; // non-branch route

    const where: any = { branchId, userId: user.id, status: 'ACTIVE' };
    if (tenantId) where.branch = { organization: { tenantId } };
    const assignment = await this.prisma.branchStaffAssignment.findFirst({
      where,
      select: { id: true, role: true },
    });

    if (role === 'BRANCH_MANAGER') {
      const managerRoles = ['BRANCH_MANAGER', 'BRANCH_ADMIN'];
      if (!assignment || !managerRoles.includes(assignment.role)) {
        throw new ForbiddenException('Branch manager is not assigned to this branch');
      }
      return true;
    }

    // Other business roles are org-level unless they hold branch assignments.
    const anyAssignment = await this.prisma.branchStaffAssignment.findFirst({
      where: {
        userId: user.id,
        status: 'ACTIVE',
        ...(tenantId ? { branch: { organization: { tenantId } } } : {}),
      },
      select: { id: true },
    });
    if (anyAssignment && !assignment) {
      throw new ForbiddenException('Staff is not assigned to this branch');
    }
    return true;
  }

  private async resolveBranchId(req: any, tenantId?: string): Promise<string | undefined> {
    if (req.params?.branchId) return req.params.branchId;

    const db = this.prisma as any;
    const params = req.params ?? {};

    if (params.classroomId) {
      const row = await db.classroom?.findUnique({
        where: { id: params.classroomId },
        select: { branchId: true, branch: { select: { organization: { select: { tenantId: true } } } } },
      });
      return this.check(row, tenantId, 'Classroom');
    }

    if (params.assignmentId) {
      const row = await db.branchStaffAssignment?.findUnique({
        where: { id: params.assignmentId },
        select: { branchId: true, branch: { select: { organization: { select: { tenantId: true } } } } },
      });
      return this.check(row, tenantId, 'Assignment');
    }

    for (const [param, model, label] of [
      ['studentId', 'student', 'Student'],
      ['leadId', 'lead', 'Lead'],
      ['enrollmentId', 'enrollment', 'Enrollment'],
    ] as const) {
      if (!params[param]) continue;
      const row = await db[model]?.findUnique({
        where: { id: params[param] },
        select: {
          branchId: true,
          organizationId: true,
          organization: { select: { tenantId: true } },
          branch: { select: { organization: { select: { tenantId: true } } } },
        },
      });
      return this.check(row, tenantId, label, true);
    }

    return undefined;
  }

  private check(
    row: any,
    tenantId: string | undefined,
    label: string,
    allowOrgFallback = false,
  ): string | undefined {
    if (!row) throw new ForbiddenException(`${label} not found for branch scope check`);
    const rowTenantId = row.branch?.organization?.tenantId ?? row.organization?.tenantId;
    if (tenantId && rowTenantId && rowTenantId !== tenantId) {
      throw new ForbiddenException(`${label} does not belong to tenant`);
    }
    if (row.branchId) return row.branchId;
    if (allowOrgFallback) return undefined; // org-level entity, no branch restriction
    throw new ForbiddenException(`${label} has no branch`);
  }
}

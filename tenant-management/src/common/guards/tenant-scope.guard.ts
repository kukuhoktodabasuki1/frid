import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { normalizeRole } from '../decorators/roles.decorator';

/**
 * Ensures every tenant-scoped role can only access its own tenant.
 * Platform roles (SUPER_ADMIN / BILLING_ADMIN / SALES_OPS / SYSTEM) are not restricted here.
 * Expects request.params.tenantId or request.params.id to contain the target tenant id.
 */
@Injectable()
export class TenantScopeGuard implements CanActivate {
  private readonly tenantScopedRoles = new Set([
    'ORG_OWNER',
    'BRANCH_MANAGER',
    'ADMIN',
    'ACADEMIC_COORDINATOR',
    'TUTOR',
    'FINANCE',
    'STUDENT',
    'PARENT',
  ]);

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    if (!user) return false;

    const role = normalizeRole(user.role);
    if (!role || !this.tenantScopedRoles.has(role)) return true;

    const targetTenantId = req.params?.tenantId ?? req.params?.id;
    if (!targetTenantId) return true; // non-tenant route
    if (!user.tenantId || user.tenantId !== targetTenantId) {
      throw new ForbiddenException('User cannot access another tenant');
    }
    return true;
  }
}

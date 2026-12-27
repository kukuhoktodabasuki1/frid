import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { StaffAssignmentStatus } from '@prisma/client';
import { BranchStaffService } from './branch-staff.service';
import { CreateBranchStaffAssignmentDto, EndBranchStaffAssignmentDto } from './dto/branch-staff.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { BranchScopeGuard } from '../../common/guards/branch-scope.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';

@Controller('tenants/:tenantId/branches/:branchId/staff-assignments')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard, BranchScopeGuard)
export class BranchStaffController {
  constructor(private readonly staff: BranchStaffService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  list(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Query('status') status?: StaffAssignmentStatus) {
    return this.staff.list(tenantId, branchId, status);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/branches/:branchId/staff-assignments')
  assign(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Body() dto: CreateBranchStaffAssignmentDto, @CurrentUser() user: AuthUser) {
    return this.staff.assign(tenantId, branchId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch(':assignmentId/end')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/branches/:branchId/staff-assignments/:assignmentId/end')
  end(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('assignmentId') assignmentId: string, @Body() dto: EndBranchStaffAssignmentDto, @CurrentUser() user: AuthUser) {
    return this.staff.end(tenantId, branchId, assignmentId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

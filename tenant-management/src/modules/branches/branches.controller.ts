import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto, SetBranchOperatingHoursDto } from './dto/update-branch.dto';
import { ChangeBranchStatusDto } from './dto/change-branch-status.dto';
import { ListBranchesQueryDto } from './dto/list-branches-query.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { BranchScopeGuard } from '../../common/guards/branch-scope.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';

@Controller('tenants/:tenantId/branches')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Post()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/branches')
  create(@Param('tenantId') tenantId: string, @Body() dto: CreateBranchDto, @CurrentUser() user: AuthUser) {
    return this.branches.create(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  findAll(@Param('tenantId') tenantId: string, @Query() q: ListBranchesQueryDto) {
    return this.branches.findAll(tenantId, q);
  }

  @Get(':branchId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard, BranchScopeGuard)
  findOne(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string) {
    return this.branches.findOne(tenantId, branchId);
  }

  @Patch(':branchId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard, BranchScopeGuard)
  update(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Body() dto: UpdateBranchDto, @CurrentUser() user: AuthUser) {
    const limited = user.role === 'BRANCH_ADMIN';
    return this.branches.update(tenantId, branchId, dto, { actorId: user.id, actorType: 'USER' }, { allowLimitedOnly: limited });
  }

  @Patch(':branchId/status')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/branches/:branchId/status')
  changeStatus(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Body() dto: ChangeBranchStatusDto, @CurrentUser() user: AuthUser) {
    return this.branches.changeStatus(tenantId, branchId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Put(':branchId/operating-hours')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard, BranchScopeGuard)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PUT /tenants/:tenantId/branches/:branchId/operating-hours')
  setOperatingHours(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Body() dto: SetBranchOperatingHoursDto, @CurrentUser() user: AuthUser) {
    return this.branches.setOperatingHours(tenantId, branchId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

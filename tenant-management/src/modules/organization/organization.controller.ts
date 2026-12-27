import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards, UseInterceptors } from '@nestjs/common';
import { OrganizationService } from './organization.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateBrandingDto, UpdateOrganizationDto } from './dto/update-organization.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';

@Controller('tenants/:tenantId/organization')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class OrganizationController {
  constructor(private readonly organization: OrganizationService) {}

  @Post()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/organization')
  create(@Param('tenantId') tenantId: string, @Body() dto: CreateOrganizationDto, @CurrentUser() user: AuthUser) {
    return this.organization.create(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  get(@Param('tenantId') tenantId: string) {
    return this.organization.getByTenant(tenantId);
  }

  @Patch()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  update(@Param('tenantId') tenantId: string, @Body() dto: UpdateOrganizationDto, @CurrentUser() user: AuthUser) {
    return this.organization.update(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Put('branding')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  updateBranding(@Param('tenantId') tenantId: string, @Body() dto: UpdateBrandingDto, @CurrentUser() user: AuthUser) {
    return this.organization.updateBranding(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { TenantConfigService } from './tenant-config.service';
import { PatchTenantConfigDto } from './dto/patch-tenant-config.dto';
import { ListConfigHistoryQueryDto } from './dto/list-config-history-query.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tenants/:tenantId/config')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class TenantConfigController {
  constructor(private readonly config: TenantConfigService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  get(@Param('tenantId') tenantId: string, @CurrentUser() user: AuthUser) {
    return this.config.get(tenantId, { tenantAdminView: user?.role === 'TENANT_ADMIN' });
  }

  @Patch()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  patch(@Param('tenantId') tenantId: string, @Body() dto: PatchTenantConfigDto, @CurrentUser() user: AuthUser) {
    return this.config.patch(
      tenantId,
      dto,
      { actorId: user.id, actorType: 'USER' },
      { tenantAdmin: user?.role === 'TENANT_ADMIN' },
    );
  }

  @Get('history')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  history(@Param('tenantId') tenantId: string, @Query() q: ListConfigHistoryQueryDto) {
    // Note: history contains masked values only; TenantScopeGuard prevents cross-tenant access.
    return this.config.history(tenantId, q);
  }
}

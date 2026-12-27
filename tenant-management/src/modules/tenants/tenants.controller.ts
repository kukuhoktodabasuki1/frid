import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantProfileDto } from './dto/update-tenant-profile.dto';
import { ActivateTenantDto } from './dto/activate-tenant.dto';
import { SuspendTenantDto } from './dto/suspend-tenant.dto';
import { DeactivateTenantDto } from './dto/deactivate-tenant.dto';
import { ListTenantsQueryDto } from './dto/list-tenants-query.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tenants')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Post()
  @Roles('SUPER_ADMIN', 'SALES_OPS')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants')
  create(@Body() dto: CreateTenantDto, @CurrentUser() user: AuthUser) {
    return this.tenants.create(dto, { actorId: user.id, actorType: 'USER' });
  }

  @Get()
  @Roles('SUPER_ADMIN')
  findAll(@Query() q: ListTenantsQueryDto) {
    return this.tenants.findAll(q);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  findOne(@Param('id') id: string) {
    return this.tenants.findOne(id);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  update(@Param('id') id: string, @Body() dto: UpdateTenantProfileDto, @CurrentUser() user: AuthUser) {
    const limited = user.role === 'TENANT_ADMIN';
    return this.tenants.updateProfile(id, dto, { actorId: user.id, actorType: 'USER' }, { allowLimitedOnly: limited });
  }

  @Post(':id/activate')
  @Roles('SUPER_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:id/activate')
  activate(@Param('id') id: string, @Body() dto: ActivateTenantDto, @CurrentUser() user: AuthUser) {
    return this.tenants.activate(id, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post(':id/suspend')
  @Roles('SUPER_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:id/suspend')
  suspend(@Param('id') id: string, @Body() dto: SuspendTenantDto, @CurrentUser() user: AuthUser) {
    return this.tenants.suspend(id, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post(':id/deactivate')
  @Roles('SUPER_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:id/deactivate')
  deactivate(@Param('id') id: string, @Body() dto: DeactivateTenantDto, @CurrentUser() user: AuthUser) {
    return this.tenants.deactivate(id, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Get(':id/status-history')
  @Roles('SUPER_ADMIN')
  statusHistory(@Param('id') id: string) {
    return this.tenants.getStatusHistory(id);
  }
}

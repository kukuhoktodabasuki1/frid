import { Body, Controller, Get, Param, Post, Put, UseGuards, UseInterceptors } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { UpsertSubscriptionDto } from './dto/upsert-subscription.dto';
import { UpgradeSubscriptionDto } from './dto/upgrade-subscription.dto';
import { DowngradeSubscriptionDto } from './dto/downgrade-subscription.dto';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { RenewSubscriptionDto } from './dto/renew-subscription.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tenants/:tenantId/subscription')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN', 'TENANT_ADMIN')
  get(@Param('tenantId') tenantId: string) {
    return this.subscriptions.getByTenant(tenantId);
  }

  @Put()
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PUT /tenants/:tenantId/subscription')
  upsert(@Param('tenantId') tenantId: string, @Body() dto: UpsertSubscriptionDto, @CurrentUser() user: AuthUser) {
    return this.subscriptions.upsert(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post('upgrade')
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/subscription/upgrade')
  upgrade(@Param('tenantId') tenantId: string, @Body() dto: UpgradeSubscriptionDto, @CurrentUser() user: AuthUser) {
    return this.subscriptions.upgrade(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post('downgrade')
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/subscription/downgrade')
  downgrade(@Param('tenantId') tenantId: string, @Body() dto: DowngradeSubscriptionDto, @CurrentUser() user: AuthUser) {
    return this.subscriptions.downgrade(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post('cancel')
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/subscription/cancel')
  cancel(@Param('tenantId') tenantId: string, @Body() dto: CancelSubscriptionDto, @CurrentUser() user: AuthUser) {
    return this.subscriptions.cancel(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post('renew')
  @Roles('SUPER_ADMIN', 'BILLING_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/subscription/renew')
  renew(@Param('tenantId') tenantId: string, @Body() dto: RenewSubscriptionDto, @CurrentUser() user: AuthUser) {
    return this.subscriptions.renew(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { UsageService } from './usage.service';
import { UsageSummaryQueryDto } from './dto/usage-summary-query.dto';
import { UsageHistoryQueryDto } from './dto/usage-history-query.dto';
import { UsageAlertsQueryDto } from './dto/usage-alerts-query.dto';
import { UsageExportDto } from './dto/usage-export.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tenants/:tenantId/usage')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get('summary')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  summary(@Param('tenantId') tenantId: string, @Query() q: UsageSummaryQueryDto) {
    return this.usage.summary(tenantId, q);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  history(@Param('tenantId') tenantId: string, @Query() q: UsageHistoryQueryDto) {
    return this.usage.history(tenantId, q);
  }

  @Get('alerts')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  alerts(@Param('tenantId') tenantId: string, @Query() q: UsageAlertsQueryDto) {
    return this.usage.listAlerts(tenantId, q);
  }

  @Post('export')
  @HttpCode(202)
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/usage/export')
  export(@Param('tenantId') tenantId: string, @Body() dto: UsageExportDto, @CurrentUser() user: AuthUser) {
    return this.usage.export(tenantId, dto, { actorId: user?.id, actorType: 'USER' });
  }
}

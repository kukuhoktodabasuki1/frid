import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tenants/:tenantId/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles('SUPER_ADMIN')
  list(@Param('tenantId') tenantId: string, @Query() q: ListAuditLogsQueryDto) {
    return this.audit.listByTenant(tenantId, q);
  }
}

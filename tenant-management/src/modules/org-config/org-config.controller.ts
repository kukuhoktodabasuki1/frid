import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { OrgConfigService } from './org-config.service';
import {
  CreateAcademicPeriodDto, CreateAcademicYearDto, CreateHolidayDto, SetDefaultOperatingHoursDto, SetDefaultTimezoneDto,
  UpdateAcademicPeriodStatusDto, UpdateAcademicYearStatusDto, UpdateHolidayDto, UpsertPolicyDto,
} from './dto/org-config.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';

@Controller('tenants/:tenantId')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard)
export class OrgConfigController {
  constructor(private readonly config: OrgConfigService) {}

  // Academic years / periods
  @Get('academic-years')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  listAcademicYears(@Param('tenantId') tenantId: string) {
    return this.config.listAcademicYears(tenantId);
  }

  @Post('academic-years')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/academic-years')
  createAcademicYear(@Param('tenantId') tenantId: string, @Body() dto: CreateAcademicYearDto, @CurrentUser() user: AuthUser) {
    return this.config.createAcademicYear(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch('academic-years/:yearId/status')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/academic-years/:yearId/status')
  setAcademicYearStatus(@Param('tenantId') tenantId: string, @Param('yearId') yearId: string, @Body() dto: UpdateAcademicYearStatusDto, @CurrentUser() user: AuthUser) {
    return this.config.setAcademicYearStatus(tenantId, yearId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Post('academic-years/:yearId/periods')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/academic-years/:yearId/periods')
  createAcademicPeriod(@Param('tenantId') tenantId: string, @Param('yearId') yearId: string, @Body() dto: CreateAcademicPeriodDto, @CurrentUser() user: AuthUser) {
    return this.config.createAcademicPeriod(tenantId, yearId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch('academic-years/:yearId/periods/:periodId/status')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/academic-years/:yearId/periods/:periodId/status')
  setAcademicPeriodStatus(@Param('tenantId') tenantId: string, @Param('yearId') yearId: string, @Param('periodId') periodId: string, @Body() dto: UpdateAcademicPeriodStatusDto, @CurrentUser() user: AuthUser) {
    return this.config.setAcademicPeriodStatus(tenantId, yearId, periodId, dto, { actorId: user.id, actorType: 'USER' });
  }

  // Holidays
  @Get('holidays')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  listHolidays(@Param('tenantId') tenantId: string, @Query('branchId') branchId?: string) {
    return this.config.listHolidays(tenantId, branchId);
  }

  @Post('holidays')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/holidays')
  createHoliday(@Param('tenantId') tenantId: string, @Body() dto: CreateHolidayDto, @CurrentUser() user: AuthUser) {
    return this.config.createHoliday(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch('holidays/:holidayId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  updateHoliday(@Param('tenantId') tenantId: string, @Param('holidayId') holidayId: string, @Body() dto: UpdateHolidayDto, @CurrentUser() user: AuthUser) {
    return this.config.updateHoliday(tenantId, holidayId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Delete('holidays/:holidayId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  deleteHoliday(@Param('tenantId') tenantId: string, @Param('holidayId') holidayId: string, @CurrentUser() user: AuthUser) {
    return this.config.deleteHoliday(tenantId, holidayId, { actorId: user.id, actorType: 'USER' });
  }

  // Policies
  @Get('policies')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  listPolicies(@Param('tenantId') tenantId: string) {
    return this.config.listPolicies(tenantId);
  }

  @Put('policies/:key')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PUT /tenants/:tenantId/policies/:key')
  upsertPolicy(@Param('tenantId') tenantId: string, @Param('key') key: string, @Body() dto: UpsertPolicyDto, @CurrentUser() user: AuthUser) {
    return this.config.upsertPolicy(tenantId, key, dto, { actorId: user.id, actorType: 'USER' });
  }

  // Org defaults
  @Put('organization/default-timezone')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PUT /tenants/:tenantId/organization/default-timezone')
  setDefaultTimezone(@Param('tenantId') tenantId: string, @Body() dto: SetDefaultTimezoneDto, @CurrentUser() user: AuthUser) {
    return this.config.setDefaultTimezone(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Put('organization/default-operating-hours')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PUT /tenants/:tenantId/organization/default-operating-hours')
  setDefaultOperatingHours(@Param('tenantId') tenantId: string, @Body() dto: SetDefaultOperatingHoursDto, @CurrentUser() user: AuthUser) {
    return this.config.setDefaultOperatingHours(tenantId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

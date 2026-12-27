import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { ClassroomsService } from './classrooms.service';
import { ChangeClassroomStatusDto, CreateClassroomDto, ListClassroomsQueryDto, UpdateClassroomDto } from './dto/classroom.dto';
import { CancelClassroomScheduleDto, CreateClassroomScheduleDto, ListClassroomScheduleQueryDto, UpdateClassroomScheduleDto } from './dto/classroom-schedule.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantScopeGuard } from '../../common/guards/tenant-scope.guard';
import { BranchScopeGuard } from '../../common/guards/branch-scope.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { Idempotent } from '../idempotency/idempotency.decorator';

@Controller('tenants/:tenantId/branches/:branchId/classrooms')
@UseGuards(JwtAuthGuard, RolesGuard, TenantScopeGuard, BranchScopeGuard)
export class ClassroomsController {
  constructor(private readonly classrooms: ClassroomsService) {}

  @Post()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/branches/:branchId/classrooms')
  create(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Body() dto: CreateClassroomDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.create(tenantId, branchId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Get()
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  list(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Query() q: ListClassroomsQueryDto) {
    return this.classrooms.list(tenantId, branchId, q);
  }

  @Get(':classroomId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  get(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string) {
    return this.classrooms.findOne(tenantId, branchId, classroomId);
  }

  @Patch(':classroomId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  update(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Body() dto: UpdateClassroomDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.update(tenantId, branchId, classroomId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch(':classroomId/status')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/branches/:branchId/classrooms/:classroomId/status')
  changeStatus(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Body() dto: ChangeClassroomStatusDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.changeStatus(tenantId, branchId, classroomId, dto, { actorId: user.id, actorType: 'USER' });
  }

  // Schedules / availability
  @Get(':classroomId/schedules')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  listSchedules(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Query() q: ListClassroomScheduleQueryDto) {
    return this.classrooms.listSchedules(tenantId, branchId, classroomId, q);
  }

  @Post(':classroomId/schedules')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('POST /tenants/:tenantId/branches/:branchId/classrooms/:classroomId/schedules')
  createSchedule(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Body() dto: CreateClassroomScheduleDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.createSchedule(tenantId, branchId, classroomId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch(':classroomId/schedules/:scheduleId')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  updateSchedule(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Param('scheduleId') scheduleId: string, @Body() dto: UpdateClassroomScheduleDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.updateSchedule(tenantId, branchId, classroomId, scheduleId, dto, { actorId: user.id, actorType: 'USER' });
  }

  @Patch(':classroomId/schedules/:scheduleId/cancel')
  @Roles('SUPER_ADMIN', 'TENANT_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('PATCH /tenants/:tenantId/branches/:branchId/classrooms/:classroomId/schedules/:scheduleId/cancel')
  cancelSchedule(@Param('tenantId') tenantId: string, @Param('branchId') branchId: string, @Param('classroomId') classroomId: string, @Param('scheduleId') scheduleId: string, @Body() dto: CancelClassroomScheduleDto, @CurrentUser() user: AuthUser) {
    return this.classrooms.cancelSchedule(tenantId, branchId, classroomId, scheduleId, dto, { actorId: user.id, actorType: 'USER' });
  }
}

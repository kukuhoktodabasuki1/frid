import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ClassroomStatus, Prisma, ScheduleStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BranchesService } from '../branches/branches.service';
import { assertClassroomTransition } from './domain/classroom-status.machine';
import { ChangeClassroomStatusDto, CreateClassroomDto, ListClassroomsQueryDto, UpdateClassroomDto } from './dto/classroom.dto';
import { CancelClassroomScheduleDto, CreateClassroomScheduleDto, ListClassroomScheduleQueryDto, UpdateClassroomScheduleDto } from './dto/classroom-schedule.dto';

type AuthCtx = { actorId: string; actorType: 'USER' | 'SYSTEM' };

@Injectable()
export class ClassroomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly branches: BranchesService,
  ) {}

  async create(tenantId: string, branchId: string, dto: CreateClassroomDto, ctx: AuthCtx) {
    await this.branches.findOne(tenantId, branchId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.classroom.create({
          data: {
            branchId,
            code: dto.code,
            name: dto.name,
            type: dto.type ?? null,
            capacity: dto.capacity,
            status: ClassroomStatus.AVAILABLE,
            building: dto.building ?? null,
            floor: dto.floor ?? null,
            locationLabel: dto.locationLabel ?? null,
            locationNote: dto.locationNote ?? null,
            facilities: (dto.facilities ?? []) as unknown as Prisma.InputJsonValue,
            metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
            createdBy: ctx.actorId,
            updatedBy: ctx.actorId,
          },
        });
        await this.audit.log(tx, {
          tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
          action: 'classroom.create', entityType: 'Classroom', entityId: created.id,
          after: this.snapshot(created),
        });
        return created;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Classroom code already exists in this branch');
      throw e;
    }
  }

  async list(tenantId: string, branchId: string, q: ListClassroomsQueryDto) {
    await this.branches.findOne(tenantId, branchId);
    const where: Prisma.ClassroomWhereInput = {
      branchId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.classroom.findMany({ where, skip: (q.page - 1) * q.limit, take: q.limit, orderBy: [{ createdAt: 'desc' }] }),
      this.prisma.classroom.count({ where }),
    ]);
    return { data, meta: { page: q.page, limit: q.limit, total } };
  }

  async findOne(tenantId: string, branchId: string, classroomId: string) {
    await this.branches.findOne(tenantId, branchId);
    const room = await this.prisma.classroom.findFirst({ where: { id: classroomId, branchId } });
    if (!room) throw new NotFoundException('Classroom not found');
    return room;
  }

  async update(tenantId: string, branchId: string, classroomId: string, dto: UpdateClassroomDto, ctx: AuthCtx) {
    const before = await this.findOne(tenantId, branchId, classroomId);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.classroom.update({
        where: { id: before.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          ...(dto.building !== undefined ? { building: dto.building } : {}),
          ...(dto.floor !== undefined ? { floor: dto.floor } : {}),
          ...(dto.locationLabel !== undefined ? { locationLabel: dto.locationLabel } : {}),
          ...(dto.locationNote !== undefined ? { locationNote: dto.locationNote } : {}),
          ...(dto.facilities !== undefined ? { facilities: dto.facilities as unknown as Prisma.InputJsonValue } : {}),
          ...(dto.metadata !== undefined ? { metadata: dto.metadata as Prisma.InputJsonValue } : {}),
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'classroom.update', entityType: 'Classroom', entityId: after.id,
        before: this.snapshot(before), after: this.snapshot(after),
      });
      return after;
    });
  }

  async changeStatus(tenantId: string, branchId: string, classroomId: string, dto: ChangeClassroomStatusDto, ctx: AuthCtx) {
    const before = await this.findOne(tenantId, branchId, classroomId);
    if (before.status === dto.status) return before;
    assertClassroomTransition(before.status, dto.status);

    if (dto.status === ClassroomStatus.INACTIVE) {
      const now = new Date();
      const active = await this.prisma.classroomSchedule.count({ where: { classroomId, status: ScheduleStatus.ACTIVE, endAt: { gt: now } } });
      if (active > 0) throw new ConflictException('Cannot inactivate classroom with active/future schedules');
    }

    return this.prisma.$transaction(async (tx) => {
      const after = await tx.classroom.update({
        where: { id: classroomId },
        data: { status: dto.status, statusReason: dto.reason ?? null, updatedBy: ctx.actorId },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'classroom.status.change', entityType: 'Classroom', entityId: classroomId,
        before: { status: before.status }, after: { status: after.status }, reason: dto.reason ?? null,
      });
      return after;
    });
  }

  // Schedules / availability

  async listSchedules(tenantId: string, branchId: string, classroomId: string, q: ListClassroomScheduleQueryDto) {
    await this.findOne(tenantId, branchId, classroomId);
    const where: Prisma.ClassroomScheduleWhereInput = {
      classroomId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to
        ? {
            AND: [
              ...(q.to ? [{ startAt: { lt: new Date(q.to) } }] : []),
              ...(q.from ? [{ endAt: { gt: new Date(q.from) } }] : []),
            ],
          }
        : {}),
    };
    return this.prisma.classroomSchedule.findMany({ where, orderBy: { startAt: 'asc' } });
  }

  async createSchedule(tenantId: string, branchId: string, classroomId: string, dto: CreateClassroomScheduleDto, ctx: AuthCtx) {
    const room = await this.findOne(tenantId, branchId, classroomId);
    if (room.status !== ClassroomStatus.AVAILABLE) throw new ConflictException('Classroom is not available for scheduling');
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    this.validateRange(startAt, endAt);

    return this.prisma.$transaction(async (tx) => {
      await this.assertNoOverlap(tx, classroomId, startAt, endAt);
      const created = await tx.classroomSchedule.create({
        data: {
          classroomId,
          title: dto.title,
          description: dto.description ?? null,
          startAt,
          endAt,
          status: ScheduleStatus.ACTIVE,
          bookedBy: dto.bookedBy ?? null,
          referenceType: dto.referenceType ?? null,
          referenceId: dto.referenceId ?? null,
          createdBy: ctx.actorId,
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'classroom.schedule.create', entityType: 'ClassroomSchedule', entityId: created.id,
        after: this.scheduleSnapshot(created),
      });
      return created;
    });
  }

  async updateSchedule(tenantId: string, branchId: string, classroomId: string, scheduleId: string, dto: UpdateClassroomScheduleDto, ctx: AuthCtx) {
    await this.findOne(tenantId, branchId, classroomId);
    const before = await this.prisma.classroomSchedule.findFirst({ where: { id: scheduleId, classroomId } });
    if (!before) throw new NotFoundException('Schedule not found');
    if (before.status === ScheduleStatus.CANCELLED) throw new ConflictException('Cancelled schedule cannot be modified');

    const startAt = dto.startAt ? new Date(dto.startAt) : before.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : before.endAt;
    this.validateRange(startAt, endAt);

    return this.prisma.$transaction(async (tx) => {
      await this.assertNoOverlap(tx, classroomId, startAt, endAt, scheduleId);
      const after = await tx.classroomSchedule.update({
        where: { id: scheduleId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.startAt !== undefined ? { startAt } : {}),
          ...(dto.endAt !== undefined ? { endAt } : {}),
          ...(dto.bookedBy !== undefined ? { bookedBy: dto.bookedBy } : {}),
          ...(dto.referenceType !== undefined ? { referenceType: dto.referenceType } : {}),
          ...(dto.referenceId !== undefined ? { referenceId: dto.referenceId } : {}),
          updatedBy: ctx.actorId,
        },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'classroom.schedule.update', entityType: 'ClassroomSchedule', entityId: after.id,
        before: this.scheduleSnapshot(before), after: this.scheduleSnapshot(after),
      });
      return after;
    });
  }

  async cancelSchedule(tenantId: string, branchId: string, classroomId: string, scheduleId: string, dto: CancelClassroomScheduleDto, ctx: AuthCtx) {
    await this.findOne(tenantId, branchId, classroomId);
    const before = await this.prisma.classroomSchedule.findFirst({ where: { id: scheduleId, classroomId } });
    if (!before) throw new NotFoundException('Schedule not found');
    if (before.status === ScheduleStatus.CANCELLED) return before;
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.classroomSchedule.update({
        where: { id: scheduleId },
        data: { status: ScheduleStatus.CANCELLED, cancelledReason: dto.reason ?? null, updatedBy: ctx.actorId },
      });
      await this.audit.log(tx, {
        tenantId, actorId: ctx.actorId, actorType: ctx.actorType,
        action: 'classroom.schedule.cancel', entityType: 'ClassroomSchedule', entityId: after.id,
        before: { status: before.status }, after: { status: after.status }, reason: dto.reason ?? null,
      });
      return after;
    });
  }

  private validateRange(startAt: Date, endAt: Date) {
    if (isNaN(startAt.getTime()) || isNaN(endAt.getTime())) throw new BadRequestException('Invalid date');
    if (startAt >= endAt) throw new BadRequestException('startAt must be before endAt');
  }

  private async assertNoOverlap(tx: Prisma.TransactionClient, classroomId: string, startAt: Date, endAt: Date, excludeId?: string) {
    const conflict = await tx.classroomSchedule.findFirst({
      where: {
        classroomId,
        status: ScheduleStatus.ACTIVE,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true, startAt: true, endAt: true, title: true },
    });
    if (conflict) {
      throw new ConflictException({ message: 'Schedule overlaps with an existing active schedule', conflict });
    }
  }

  private snapshot(c: any) {
    const { id, branchId, code, name, type, capacity, status, building, floor, locationLabel, locationNote, facilities, metadata, statusReason } = c;
    return { id, branchId, code, name, type, capacity, status, building, floor, locationLabel, locationNote, facilities, metadata, statusReason };
  }
  private scheduleSnapshot(s: any) {
    const { id, classroomId, title, description, startAt, endAt, status, bookedBy, referenceType, referenceId, cancelledReason } = s;
    return { id, classroomId, title, description, startAt, endAt, status, bookedBy, referenceType, referenceId, cancelledReason };
  }
}

import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ScheduleStatus } from '@prisma/client';

export class CreateClassroomScheduleDto {
  @IsString() @IsNotEmpty() @MaxLength(255)
  title!: string;

  @IsOptional() @IsString()
  description?: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;

  @IsOptional() @IsUUID()
  bookedBy?: string;

  @IsOptional() @IsString() @MaxLength(50)
  referenceType?: string;

  @IsOptional() @IsUUID()
  referenceId?: string;
}

export class UpdateClassroomScheduleDto {
  @IsOptional() @IsString() @MaxLength(255) title?: string;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional() @IsDateString() startAt?: string;
  @IsOptional() @IsDateString() endAt?: string;
  @IsOptional() @IsUUID() bookedBy?: string | null;
  @IsOptional() @IsString() @MaxLength(50) referenceType?: string | null;
  @IsOptional() @IsUUID() referenceId?: string | null;
}

export class CancelClassroomScheduleDto {
  @IsOptional() @IsString() @MaxLength(1000)
  reason?: string;
}

export class ListClassroomScheduleQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;
}

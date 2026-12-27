import { IsBoolean, IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AcademicYearStatus, AcademicPeriodStatus, HolidayScope } from '@prisma/client';

export class CreateAcademicYearDto {
  @IsString() @IsNotEmpty() @MaxLength(100)
  name!: string;
  @IsDateString() startDate!: string;
  @IsDateString() endDate!: string;
}

export class UpdateAcademicYearStatusDto {
  @IsEnum(AcademicYearStatus) status!: AcademicYearStatus;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class CreateAcademicPeriodDto {
  @IsString() @IsNotEmpty() @MaxLength(100)
  name!: string;
  @IsDateString() startDate!: string;
  @IsDateString() endDate!: string;
}

export class UpdateAcademicPeriodStatusDto {
  @IsEnum(AcademicPeriodStatus) status!: AcademicPeriodStatus;
}

export class CreateHolidayDto {
  @IsEnum(HolidayScope) scope!: HolidayScope;
  @IsOptional() @IsUUID() branchId?: string;
  @IsString() @IsNotEmpty() @MaxLength(255) name!: string;
  @IsDateString() startDate!: string;
  @IsDateString() endDate!: string;
  @IsOptional() @IsBoolean() isRecurringYearly?: boolean;
  @IsOptional() @IsString() note?: string;
}

export class UpdateHolidayDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsBoolean() isRecurringYearly?: boolean;
  @IsOptional() @IsString() note?: string | null;
}

export class UpsertPolicyDto {
  @IsNotEmpty()
  value!: unknown;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class SetDefaultTimezoneDto {
  @IsString() @IsNotEmpty() @MaxLength(64)
  defaultTimezone!: string;
}

export class SetDefaultOperatingHoursDto {
  @IsNotEmpty()
  defaultOperatingHours!: any;
}

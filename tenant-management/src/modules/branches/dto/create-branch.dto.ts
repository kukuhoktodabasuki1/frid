import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class OperatingHourDto {
  @IsInt() @Min(0) @Max(6) dayOfWeek!: number; // 0=Sun ... 6=Sat
  @IsBoolean() isOpen!: boolean;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) openTime?: string | null;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) closeTime?: string | null;
}

export class CreateBranchDto {
  @IsString() @Matches(/^[a-z0-9-]+$/) @MaxLength(64) code!: string;
  @IsString() @IsNotEmpty() @MaxLength(255) name!: string;
  @IsOptional() @IsBoolean() isMain?: boolean;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;

  @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @IsOptional() @IsString() @MaxLength(255) contactPerson?: string;

  @IsOptional() @IsString() addressLine?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsString() @MaxLength(2) country?: string;
  @IsOptional() @Type(() => Number) @IsNumber() latitude?: number;
  @IsOptional() @Type(() => Number) @IsNumber() longitude?: number;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => OperatingHourDto) operatingHours?: OperatingHourDto[];
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsNumber, IsObject, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { OperatingHourDto } from './create-branch.dto';

export class UpdateBranchDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsBoolean() isMain?: boolean;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;

  @IsOptional() @IsEmail() @MaxLength(255) email?: string | null;
  @IsOptional() @IsString() @MaxLength(50) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(255) contactPerson?: string | null;

  @IsOptional() @IsString() addressLine?: string | null;
  @IsOptional() @IsString() @MaxLength(100) city?: string | null;
  @IsOptional() @IsString() @MaxLength(100) province?: string | null;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string | null;
  @IsOptional() @IsString() @MaxLength(2) country?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber() latitude?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() longitude?: number | null;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => OperatingHourDto) operatingHours?: OperatingHourDto[];
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class SetBranchOperatingHoursDto {
  @ValidateNested({ each: true }) @Type(() => OperatingHourDto)
  operatingHours!: OperatingHourDto[];
}

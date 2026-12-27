import { IsEmail, IsObject, IsOptional, IsString, MaxLength, ValidateIf, Matches, IsNumber } from 'class-validator';
import { Type } from 'class-transformer';

export class OrganizationBrandingDto {
  @IsOptional() @IsString() @MaxLength(255) displayName?: string;
  @IsOptional() @IsString() @Matches(/^#([0-9A-Fa-f]{6})$/, { message: 'primaryColor must be hex' }) primaryColor?: string;
  @IsOptional() @IsString() @Matches(/^#([0-9A-Fa-f]{6})$/, { message: 'secondaryColor must be hex' }) secondaryColor?: string;
}

export class CreateOrganizationDto {
  @IsString() @MaxLength(255) name!: string;
  @IsOptional() @IsString() @MaxLength(255) legalName?: string;
  @IsOptional() @IsString() logoUrl?: string;
  @IsOptional() @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @IsOptional() @IsString() @MaxLength(50) whatsapp?: string;
  @IsOptional() @IsString() @MaxLength(255) website?: string;
  @IsOptional() @IsString() @MaxLength(255) contactPerson?: string;
  @IsOptional() @IsString() addressLine?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsString() @MaxLength(2) country?: string;
  @IsOptional() @Type(() => Number) @IsNumber() latitude?: number;
  @IsOptional() @Type(() => Number) @IsNumber() longitude?: number;
  @IsOptional() @IsString() @MaxLength(100) registrationNumber?: string;
  @IsOptional() @IsString() @MaxLength(100) businessType?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() @MaxLength(64) defaultTimezone?: string;
  @IsOptional() defaultOperatingHours?: any;
  @IsOptional() @IsObject() branding?: Record<string, unknown>;
  @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

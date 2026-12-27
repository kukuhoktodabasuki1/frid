import { IsEmail, IsNumber, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateOrganizationDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(255) legalName?: string;
  @IsOptional() @IsString() logoUrl?: string | null;
  @IsOptional() @IsEmail() @MaxLength(255) email?: string | null;
  @IsOptional() @IsString() @MaxLength(50) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(50) whatsapp?: string | null;
  @IsOptional() @IsString() @MaxLength(255) website?: string | null;
  @IsOptional() @IsString() @MaxLength(255) contactPerson?: string | null;
  @IsOptional() @IsString() addressLine?: string | null;
  @IsOptional() @IsString() @MaxLength(100) city?: string | null;
  @IsOptional() @IsString() @MaxLength(100) province?: string | null;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string | null;
  @IsOptional() @IsString() @MaxLength(2) country?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber() latitude?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() longitude?: number | null;
  @IsOptional() @IsString() @MaxLength(100) registrationNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(100) businessType?: string | null;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional() @IsString() @MaxLength(64) defaultTimezone?: string;
  @IsOptional() defaultOperatingHours?: any;
  @IsOptional() @IsObject() branding?: Record<string, unknown>;
  @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class UpdateBrandingDto {
  @IsOptional() @IsString() @MaxLength(255) displayName?: string;
  @IsOptional() @IsString() @Matches(/^#([0-9A-Fa-f]{6})$/, { message: 'primaryColor must be hex like #AABBCC' }) primaryColor?: string;
  @IsOptional() @IsString() @Matches(/^#([0-9A-Fa-f]{6})$/, { message: 'secondaryColor must be hex like #AABBCC' }) secondaryColor?: string;
  @IsOptional() @IsString() logoUrl?: string | null;
}

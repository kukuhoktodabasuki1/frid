import { IsEmail, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateTenantProfileDto {
  // code/status/id are intentionally NOT allowed
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  primaryAdminName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  primaryAdminEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  brandingLogoUrl?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

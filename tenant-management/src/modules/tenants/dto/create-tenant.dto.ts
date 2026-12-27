import { Type } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

class PrimaryAdminDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;
}

export class CreateTenantDto {
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'code must be a lowercase slug (a-z, 0-9, hyphen)' })
  @MaxLength(64)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @ValidateNested()
  @Type(() => PrimaryAdminDto)
  primaryAdmin!: PrimaryAdminDto;

  @IsUUID()
  planId!: string;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

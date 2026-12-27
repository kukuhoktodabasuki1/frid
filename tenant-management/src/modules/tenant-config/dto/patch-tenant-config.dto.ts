import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class PatchTenantConfigItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  key!: string;

  @IsDefined()
  value!: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class PatchTenantConfigDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PatchTenantConfigItemDto)
  items!: PatchTenantConfigItemDto[];

  @IsOptional()
  @IsDateString()
  effectiveAt?: string;
}

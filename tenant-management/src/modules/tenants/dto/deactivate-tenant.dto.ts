import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { DataHandlingPolicy } from '@prisma/client';

export class DeactivateTenantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @IsEnum(DataHandlingPolicy)
  dataHandlingPolicy!: DataHandlingPolicy;

  @IsString()
  @IsNotEmpty()
  confirmName!: string; // must match tenant.name
}

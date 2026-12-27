import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { UsageSource } from '@prisma/client';

export class IngestUsageDto {
  @IsString()
  metricKey!: string;

  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  usedValue!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  limitValue?: number;

  @IsOptional()
  @IsEnum(UsageSource)
  source: UsageSource = UsageSource.AGGREGATED;

  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}

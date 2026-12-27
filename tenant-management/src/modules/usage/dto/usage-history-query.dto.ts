import { IsDateString, IsIn, IsOptional, IsString } from 'class-validator';

export class UsageHistoryQueryDto {
  @IsOptional()
  @IsString()
  metricKey?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsIn(['raw', 'day', 'month'])
  granularity: 'raw' | 'day' | 'month' = 'day';
}

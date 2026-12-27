import { IsDateString, IsIn, IsOptional, IsString } from 'class-validator';

export class UsageExportDto {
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
  @IsIn(['csv', 'json'])
  format?: 'csv' | 'json' = 'csv';
}

import { IsEnum, IsOptional } from 'class-validator';
import { AlertStatus } from '@prisma/client';

export class UsageAlertsQueryDto {
  @IsOptional()
  @IsEnum(AlertStatus)
  status?: AlertStatus;
}

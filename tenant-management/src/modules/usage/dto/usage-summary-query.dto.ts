import { IsIn, IsOptional } from 'class-validator';

export class UsageSummaryQueryDto {
  @IsOptional()
  @IsIn(['current'])
  period: 'current' = 'current';
}

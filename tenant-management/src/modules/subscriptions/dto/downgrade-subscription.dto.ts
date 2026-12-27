import { IsIn, IsUUID } from 'class-validator';

export class DowngradeSubscriptionDto {
  @IsUUID()
  planId!: string;

  @IsIn(['now', 'period_end'])
  effectiveAt: 'now' | 'period_end' = 'period_end';
}

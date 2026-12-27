import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { BillingCycle } from '@prisma/client';

export class UpsertSubscriptionDto {
  @IsUUID()
  planId!: string;

  @IsEnum(BillingCycle)
  billingCycle!: BillingCycle;

  @IsOptional()
  @IsDateString()
  periodStart?: string;
}

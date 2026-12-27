import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class UpgradeSubscriptionDto {
  @IsUUID()
  planId!: string;

  @IsOptional()
  @IsBoolean()
  effectiveNow: boolean = true;
}

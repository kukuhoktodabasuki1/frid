import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelSubscriptionDto {
  @IsOptional()
  @IsBoolean()
  atPeriodEnd: boolean = true;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RenewSubscriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  billingReference?: string;
}
